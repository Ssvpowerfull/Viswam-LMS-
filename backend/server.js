import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import connectDB from './config/database.js';
import superAdminRoutes from './routes/superAdmin.js';
import adminRoutes from './routes/admin.js';
import abacusRoutes from './routes/abacus.js';
import abacusPortalRoutes from './routes/abacusPortal.js';
import { verifyToken, verifySuperAdmin } from './middleware/auth.js';
import { getCalendarEvents, createCalendarEvent } from './controllers/calendarController.js';
import User from './models/User.js';
import { SUPER_ADMIN_CREDENTIALS_LIST } from './constants/superAdminConstants.js';

// Get current directory for ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables - explicitly specify path
dotenv.config({ path: join(__dirname, '.env') });

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware - Allow multiple origins including custom domain
const allowedOrigins = [
  process.env.FRONTEND_URL,
  // Legacy Vercel frontend hostnames (kept for old preview URLs)
  'https://asli-frontend.vercel.app',
  'http://localhost:5173'
].filter(Boolean);

app.use(cors({
  origin: function (origin, callback) {
    // Allow requests with no origin (like mobile apps or curl requests)
    if (!origin) return callback(null, true);
    
    // Check if origin is in allowed list
    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    
    // Legacy asli-frontend Vercel preview URLs
    if (origin && origin.match(/^https:\/\/asli-frontend.*\.vercel\.app$/)) {
      return callback(null, true);
    }
    
    // Allow localhost during development
    if (origin && origin.match(/^http:\/\/localhost:(5173|4173|4174)$/)) {
      return callback(null, true);
    }
    
    callback(null, true); // Allow all for now, can restrict later
  },
  credentials: true
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Connect to Database
connectDB();

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    service: 'Viswam LMS Backend',
    version: '1.0.0'
  });
});

// Auth login — username + password (shared with index.js)
app.post('/api/auth/login', async (req, res) => {
  try {
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Database not connected. Please try again.',
      });
    }
    const { authenticateWithUsernamePassword } = await import('./services/authLoginService.js');
    const result = await authenticateWithUsernamePassword(req.body);
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined,
    });
  }
});

// Refresh JWT — extend stay-logged-in without re-entering password
app.post('/api/auth/refresh', async (req, res) => {
  try {
    const bearer = req.headers.authorization?.replace(/^Bearer\s+/i, '').trim();
    const { refreshAccessToken } = await import('./services/authLoginService.js');
    const result = await refreshAccessToken(bearer);
    return res.status(result.status).json(result.body);
  } catch (error) {
    console.error('Token refresh error:', error);
    res.status(500).json({ success: false, message: 'Could not refresh session' });
  }
});

// Auth verification endpoint
app.get('/api/auth/me', async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({
        success: false,
        message: 'No token provided'
      });
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your-secret-key');
    
    // Get user from database
    const user = await User.findById(decoded.id).select('-password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      user: {
        id: user._id,
        username: user.username || '',
        email: user.email || '',
        fullName: user.fullName,
        role: user.role,
        firstLogin: user.firstLogin === true,
        profileCompleted: user.profileCompleted === true,
      }
    });
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(401).json({
      success: false,
      message: 'Invalid token'
    });
  }
});

// Calendar API — same aliases as index.js (frontend calls /api/calendar/events)
// Without these, /api/calendar/events returns 404 when this file is the process entry (e.g. server:minimal).
app.get('/api/calendar/events', verifyToken, verifySuperAdmin, getCalendarEvents);
app.post('/api/calendar/events', verifyToken, verifySuperAdmin, createCalendarEvent);
app.get('/api/super-admin/calendar/events', verifyToken, verifySuperAdmin, getCalendarEvents);
app.post('/api/super-admin/calendar/events', verifyToken, verifySuperAdmin, createCalendarEvent);
// Super Admin Routes
app.use('/api/abacus', abacusRoutes);
app.use('/api', abacusPortalRoutes);
app.use('/api/super-admin', superAdminRoutes);

// Protected routes (require authentication)
app.use('/api/super-admin/protected', verifyToken, verifySuperAdmin, superAdminRoutes);

// Admin Routes
app.use('/api/admin', adminRoutes);

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err);
  
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      success: false,
      message: 'Validation Error',
      errors: Object.values(err.errors).map(e => e.message)
    });
  }
  
  if (err.name === 'CastError') {
    return res.status(400).json({
      success: false,
      message: 'Invalid ID format'
    });
  }
  
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: 'Duplicate entry found'
    });
  }
  
  res.status(500).json({
    success: false,
    message: 'Internal Server Error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'Route not found'
  });
});

// Start server
app.listen(PORT, () => {
  console.log('🚀 Super Admin Backend Server Started!');
  console.log(`📡 Server running on port ${PORT}`);
  
  // Base URL from environment (see BASE_URL / API_BASE_URL)
  const baseUrl = process.env.BASE_URL || 
                  process.env.API_BASE_URL || 
                  `http://localhost:${PORT}`;
  
  console.log(`🌐 API Base URL: ${baseUrl}`);
  console.log(`🔐 Super Admin Login: ${baseUrl}/api/super-admin/login`);
  console.log(`📊 Dashboard Stats: ${baseUrl}/api/super-admin/stats`);
  console.log('');
  console.log('🔑 Super Admin Credentials:');
  console.log('   Username: Viswamott-2026');
  console.log('   Password: Viswam');
  console.log('');
  
  const frontendUrl = process.env.FRONTEND_URL || 
                      process.env.CLIENT_URL || 
                      'http://localhost:5173';
  console.log(`📱 Frontend should connect to: ${frontendUrl}`);
  console.log('✅ Ready to accept requests!');
});

export default app;
