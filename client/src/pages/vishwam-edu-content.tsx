import { useState } from 'react';
import { Link } from 'wouter';
import Navigation from '@/components/navigation';
import VishwamEduContent from '@/components/student/vishwam-edu-content';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useIsMobile } from '@/hooks/use-mobile';

export default function VishwamEduContentPage() {
  const isMobile = useIsMobile();

  return (
    <>
      <Navigation />
      <div className="min-h-screen bg-sky-50 pt-20 pb-12 px-2 sm:px-4 lg:px-6 relative">
        <div className="w-full">
          
          <div className="mb-8">
            <div className="flex items-center space-x-3 mb-2">
              <div className="w-12 h-12 bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg sm:text-xl">VE</span>
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Vishwam Edu</h1>
                <p className="text-gray-600">Licensed study materials for your school program</p>
              </div>
            </div>
          </div>
          <VishwamEduContent />
        </div>
      </div>
    </>
  );
}

