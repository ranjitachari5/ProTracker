# ProTracker

**A Personal Learning & Progress Tracking Platform**

ProTracker helps you organize courses, track learning progress, manage goals, and monitor your daily learning activities. It provides a web application and a Windows desktop application with offline-first capabilities.

[Live Web App](https://pro-tracker-brown.vercel.app/) · [GitHub Repository](https://github.com/ranjitachari5/ProTracker) · [Download Desktop App](https://github.com/ranjitachari5/ProTracker/releases/latest)

---

## Features

### Learning Management
- Create and manage courses.
- Organize learning content and lessons.
- Track course completion and learning progress.
- Import learning content from supported YouTube links.

### Goals & Productivity
- Set personal learning goals.
- Track daily learning activity.
- Record learning sessions.
- Monitor progress through dashboard analytics.

### Desktop Application
- Native Windows desktop application powered by Electron.
- Google OAuth authentication.
- Persistent login across application restarts.
- Local SQLite database.
- Offline access to locally stored learning data.
- Create and update learning data without an internet connection.
- Automatic synchronization when connectivity returns.
- Secure local session storage using Electron safeStorage.

### Web Application
- Access ProTracker through a browser.
- Django REST API integration.
- JWT-based authentication.
- Centralized PostgreSQL data storage.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS |
| Backend | Python, Django, Django REST Framework |
| Database | PostgreSQL, SQLite |
| Desktop | Electron |
| Authentication | Google OAuth 2.0, JWT, PKCE |
| Data Visualization | Recharts |
| API Communication | Axios |
| Deployment | Vercel, Render |
| Development | Git, GitHub, Docker |

---

## Application Links

| Application | URL |
|---|---|
| Web App | https://pro-tracker-brown.vercel.app/ |
| Backend API | https://protracker-4aga.onrender.com/ |
| GitHub | https://github.com/ranjitachari5/ProTracker |
| Desktop Releases | https://github.com/ranjitachari5/ProTracker/releases |

---

## Windows Desktop Installation

1. Visit the [ProTracker Releases](https://github.com/ranjitachari5/ProTracker/releases) page.
2. Download the latest `ProTracker Setup` Windows installer.
3. Run the downloaded `.exe` file.
4. Complete the installation.
5. Launch ProTracker.
6. Sign in using Google while connected to the internet.

### Offline Usage

After successfully signing in online:

- Your authenticated session is stored securely on the device.
- Locally available learning data remains accessible offline.
- You can make supported changes without an internet connection.
- Pending changes are synchronized when the internet connection returns.

**Note:** Initial authentication requires an internet connection. Keep the application open or reopen it after reconnecting to allow synchronization.

---

## Architecture

```text
                 ProTracker
                      |
          +-----------+-----------+
          |                       |
      Web App                 Desktop App
          |                       |
      React UI                React UI
          |                       |
      Django API          Electron Main Process
          |                       |
      PostgreSQL             SQLite Database
                                  |
                             Sync Engine
                                  |
                              Django API
                                  |
                              PostgreSQL
```

The web application communicates directly with the Django REST API. The desktop application uses a local SQLite database and a synchronization engine to exchange data with the backend.

---

## Project Structure

```text
ProTracker/
│
├── backend/
│   ├── apps/
│   │   ├── accounts/
│   │   ├── courses/
│   │   ├── goals/
│   │   ├── progress/
│   │   └── integrations/
│   ├── config/
│   └── requirements.txt
│
├── frontend/
│   ├── electron/
│   │   ├── main.cjs
│   │   ├── preload.cjs
│   │   ├── database.cjs
│   │   ├── authStorage.cjs
│   │   ├── apiClient.cjs
│   │   └── syncEngine.cjs
│   │
│   ├── src/
│   ├── package.json
│   └── vite.config.js
│
└── README.md
```

---

## Local Development

### Prerequisites

- Python 3.12+
- Node.js and npm
- PostgreSQL
- Git

### Clone the repository

```bash
git clone https://github.com/ranjitachari5/ProTracker.git
cd ProTracker
```

### Backend Setup

```bash
cd backend
python -m venv venv
```

Activate the virtual environment.

Windows PowerShell:

```powershell
.\venv\Scripts\Activate.ps1
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Configure the backend environment variables and PostgreSQL database, then run:

```bash
python manage.py migrate
python manage.py runserver
```

### Frontend Setup

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

### Run the Desktop Application

From the frontend directory:

```bash
npm run desktop:dev
```

### Build the Windows Installer

```bash
npm run desktop:build
```

The installer is generated in:

```text
frontend/release/
```

---

## Security

- JWT-based API authentication.
- Google OAuth 2.0 authorization using PKCE for desktop login.
- Electron context isolation and disabled Node.js integration in the renderer.
- Secure local credential storage using Electron safeStorage.
- Sensitive OAuth client secrets remain on the backend.
- User-scoped data access through the backend API.

Never commit environment files, API keys, OAuth secrets, or private credentials to GitHub.

---

## Current Limitations

- Initial Google authentication requires internet connectivity.
- Offline changes synchronize when connectivity is restored.
- Advanced multi-device conflict resolution is not yet fully implemented.
- Server-side deletion reconciliation is not yet fully implemented.
- The desktop application currently targets Windows.

---

## Rate Limiting & Brute-Force Protection

ProTracker uses Redis-backed DRF throttling (`django.core.cache.backends.redis.RedisCache`) across authentication endpoints:

- `POST /api/auth/login/`: `5/min` per IP (`THROTTLE_LOGIN_IP`) and `10/hour` per normalized SHA-256-hashed username (`THROTTLE_LOGIN_USERNAME`).
- `POST /api/auth/register/`: `5/hour` per IP (`THROTTLE_REGISTER_IP`).
- `POST /api/auth/google/` and `POST /api/auth/google/desktop/`: `10/min` per IP (`THROTTLE_GOOGLE_IP`).
- `POST /api/auth/refresh/`: `30/min` per IP (`THROTTLE_REFRESH_IP`).
- `/admin/login/`: protected by `django-axes` (`AXES_ONLY_ADMIN_SITE = True`, `AXES_FAILURE_LIMIT = 5`).

**Fail-open tradeoff & concurrency note**: If Redis is unreachable, throttle classes log an error and **fail open** (allow the request) rather than returning HTTP 500, prioritizing login availability over strict rate enforcement during cache outages. Additionally, DRF's built-in cache throttles perform non-atomic read-modify-write operations, so limits are approximate under high concurrency across multiple Gunicorn workers.

---

## Future Improvements

- Automatic desktop application updates.
- Improved multi-device synchronization and conflict resolution.
- Cross-platform desktop support.
- Enhanced analytics and learning insights.
- More integrations with learning platforms.

---

## License

Add a license before permitting others to reuse, modify, or distribute this project. Until then, no open-source license is granted by this README.

---

**Built to make consistent learning measurable.**


## License

ProTracker is licensed under the PolyForm Noncommercial
License 1.0.0.

You are welcome to:
- Fork this repository.
- Experiment with the source code.
- Modify and improve the application.
- Use it for personal and educational projects.
- Share permitted noncommercial modifications.

Commercial use, selling, or commercial redistribution
requires prior written permission from the copyright
holder.

Copyright (c) 2026 Ranjit Kumar A.

License: https://polyformproject.org/licenses/noncommercial/1.0.0
