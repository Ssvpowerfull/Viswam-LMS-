# SkillHour — Windows installation guide

**SkillHour by Viswam Edutech**  
*One hour closer to success everyday.*

Use this guide when you receive the desktop setup file from your school or administrator.

---

## Which file to use?

| File | When to use |
|------|-------------|
| **`SkillHour-Setup-1.0.0.exe`** | **Recommended** — installs SkillHour with a step-by-step wizard |
| `SkillHour-Portable-1.0.0-x64.exe` | Optional — runs without installing (no Start Menu entry) |

---

## Step-by-step installation (Setup file)

### Step 1 — Download the setup file

Save **`SkillHour-Setup-1.0.0.exe`** to your Downloads folder (or Desktop).

### Step 2 — Run the setup

1. Double-click **`SkillHour-Setup-1.0.0.exe`**
2. If Windows shows **“Windows protected your PC”**:
   - Click **More info**
   - Click **Run anyway**  
   *(This appears because the app is not code-signed yet. The file is safe when obtained from your school or Viswam Edutech.)*

### Step 3 — Welcome screen

1. The installer opens with **“Install SkillHour”**
2. Read the short summary
3. Click **Next**

### Step 4 — Choose install location

1. The default folder is:

   ```
   C:\Users\<YourName>\AppData\Local\Programs\SkillHour
   ```

2. To change it, click **Browse** and pick another folder
3. Click **Next**

### Step 5 — Install

1. Click **Install**
2. Wait until the progress bar finishes (usually under a minute)

### Step 6 — Finish

1. Click **Finish**
2. If **“Launch SkillHour”** is checked, the app opens automatically
3. You can also open SkillHour from:
   - **Desktop** shortcut — **SkillHour**
   - **Start Menu** → **SkillHour**

---

## Where SkillHour is saved on your PC

### Program files (the application itself)

After installation, SkillHour is stored here by default:

```
C:\Users\<YourName>\AppData\Local\Programs\SkillHour\
```

Main executable:

```
C:\Users\<YourName>\AppData\Local\Programs\SkillHour\SkillHour.exe
```

> **Tip:** In File Explorer, paste `%LOCALAPPDATA%\Programs\SkillHour` in the address bar to open this folder quickly.

### App data (your login & downloads)

SkillHour saves **your session** and **offline OTT video downloads** here:

```
C:\Users\<YourName>\AppData\Roaming\viswam-lms-desktop\
```

> **Tip:** Paste `%APPDATA%\viswam-lms-desktop` in File Explorer to open this folder.

| Stored here | Examples |
|-------------|----------|
| Login session | Stays signed in between restarts |
| Offline OTT videos | Videos you downloaded for offline viewing |
| App preferences | Theme and desktop settings |

Uninstalling SkillHour **does not** delete this folder by default (your downloads are kept unless you remove the folder manually).

---

## Portable version (no installer)

If you use **`SkillHour-Portable-1.0.0-x64.exe`**:

1. Double-click the file — SkillHour runs immediately
2. No Start Menu or Desktop shortcut is created automatically
3. Windows may extract files to a temporary folder while the app runs
4. App data is still saved in `%APPDATA%\viswam-lms-desktop`

---

## Uninstall SkillHour

**Option A — Settings**

1. Open **Windows Settings** → **Apps** → **Installed apps**
2. Find **SkillHour**
3. Click **Uninstall** and follow the prompts

**Option B — Start Menu**

1. Start Menu → **SkillHour** folder → **Uninstall SkillHour**

---

## Requirements

- Windows 10 or Windows 11 (64-bit)
- Internet connection (for login and syncing with the LMS server)

---

## Need help?

Inside the running app: **Help** → **About SkillHour** to see your install path and app data folder.

For school login issues, contact your **school administrator**.
