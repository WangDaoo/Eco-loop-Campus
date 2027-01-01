# Eco-loop Campus - Mô hình phân loại và tái chế rác thải trong trường học theo hướng kinh tế tuần hoàn

Eco-loop Campus là hệ thống quản lý phân loại, thu gom và tái chế rác thải trong khuôn viên trường. Repository này chứa web quản trị, backend FastAPI, PostgreSQL native, AI phân loại rác và app mobile Android cho sinh viên/tình nguyện viên.

Dự án dùng AI như một lớp hỗ trợ, không thay thế quy trình xác nhận thật. Luồng chính là sinh viên gửi rác tái chế, app tạo QR giao dịch, tình nguyện viên quét QR và gửi ảnh minh chứng, hệ thống ghi nhận Ecopoint sau khi xác nhận.

![Project Status](https://img.shields.io/badge/Status-Active-success)
![Python](https://img.shields.io/badge/Python-3.10-blue)
![React](https://img.shields.io/badge/React-Admin_Web-61DAFB)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15%2B-336791)
![Windows](https://img.shields.io/badge/Windows-Native_Server-0078D4)
![Expo](https://img.shields.io/badge/Expo-Mobile_App-000020)
![TensorFlow](https://img.shields.io/badge/TensorFlow-2.13-orange)

---

## Table of Contents

- [Problem Statement](#problem-statement)
- [Objectives](#objectives)
- [System Architecture](#system-architecture)
- [Technologies Used](#technologies-used)
- [Features](#features)
- [Deployment and Local URLs](#deployment-and-local-urls)
- [Installation and Setup](#installation-and-setup)
- [Public Setup with Cloudflare Tunnel](#public-setup-with-cloudflare-tunnel)
- [Usage](#usage)
- [Project Structure](#project-structure)
- [AI Model and Waste Mapping](#ai-model-and-waste-mapping)
- [PostgreSQL Data Model](#postgresql-data-model)
- [Mobile App Direction](#mobile-app-direction)
- [Future Scope](#future-scope)
- [Testing](#testing)
- [Credits and Acknowledgements](#credits-and-acknowledgements)

---

## Problem Statement

Việc phân loại rác trong môi trường trường học dễ bị thiếu dữ liệu, thiếu xác nhận thật và khó tạo động lực lâu dài cho sinh viên. Nếu rác tái chế, rác hữu cơ, pin/nguy hại và rác còn lại bị trộn lẫn, nhà trường khó theo dõi hiệu quả thu gom, khó thống kê báo cáo và khó khuyến khích hành vi xanh.

Eco-loop Campus giải quyết vấn đề bằng cách kết hợp:

- Trạm/thùng rác có QR định danh rõ ràng.
- App student để gửi rác, tạo QR giao dịch và theo dõi điểm.
- App volunteer để quét QR, chụp ảnh minh chứng và xác nhận.
- Web admin để quản lý người dùng, trạm, avatar, phần thưởng, nhiệm vụ, feedback và báo cáo.
- PostgreSQL làm nguồn dữ liệu gốc.
- FastAPI làm backend Auth/API/AI.
- AI MobileNetV2 hỗ trợ gợi ý phân loại rác.

Trọng tâm dự án không chỉ là nhận diện ảnh. Hệ thống cần vận hành được một vòng tuần hoàn trong trường: tạo dữ liệu đúng, xác nhận giao dịch thật, cộng điểm minh bạch, chặn gian lận QR và xuất báo cáo cho quản lý.

---

## Objectives

1. **Campus Waste Operation Management**
   Quản lý trạm/thùng rác, QR, người dùng, avatar, phản hồi, Ecopoint, phần thưởng, nhiệm vụ và báo cáo vận hành.

2. **Student Recycling Workflow**
   Cho phép sinh viên đăng ký/đăng nhập, tìm trạm, quét QR trạm, gửi rác, tạo QR giao dịch, nhận điểm sau khi được xác nhận và đổi thưởng.

3. **Volunteer Verification Workflow**
   Cho phép tình nguyện viên đăng ký ở trạng thái chờ duyệt, được admin duyệt, chọn trạm trực, quét QR giao dịch, gửi proof và xác nhận/từ chối/yêu cầu xem xét.

4. **AI-Assisted Waste Classification**
   Dùng MobileNetV2 phân loại 10 lớp rác và ánh xạ sang nhóm thùng phù hợp bằng tiếng Việt.

5. **Ecopoint and Engagement**
   Ghi nhận điểm, lịch sử điểm, bảng xếp hạng, nhiệm vụ xanh, yêu cầu đổi thưởng và trạng thái phần thưởng.

6. **Portable Server Deployment**
   Cho phép chuyển dự án sang laptop server Windows bằng PostgreSQL native + backend + web ổn định trong LAN, không cần Docker/WSL2.

---

## System Architecture

```mermaid
flowchart LR
  StudentApp[Mobile App - Student] --> FastAPI[FastAPI Backend]
  VolunteerApp[Mobile App - Volunteer] --> FastAPI
  AdminWeb[React Admin Web] --> FastAPI

  FastAPI --> PostgreSQL[(PostgreSQL Database)]
  FastAPI --> Uploads[Local Uploads]
  FastAPI --> Model[MobileNetV2 Waste Model]
  FastAPI --> AIQueue[In-memory AI Queue]

  PostgreSQL --> Reports[Reports]
  PostgreSQL --> Points[Ecopoint]
  PostgreSQL --> CampusMap[Campus Map and Bin Stations]
```

Current system boundaries:

| Layer | Current responsibility |
|---|---|
| React admin web | Admin dashboard, CRUD screens, reports, map, avatar, AI testing |
| FastAPI backend | Auth, admin API, mobile API, upload files, QR/Ecopoint transaction, AI queue |
| PostgreSQL | Source of truth for users, bins, QR, submissions, points, rewards, missions, feedback |
| Local uploads | Avatar presets, personal profile photos, proof images, AI prediction images served through `/uploads/...` |
| Mobile app | Student and volunteer workflows, backend polling, QR, map, AI suggestion |
| Native Windows server | Runs PostgreSQL, FastAPI backend and web admin on a laptop server |

Supabase is no longer the runtime database/auth provider. Some Supabase SQL files remain only as legacy/demo/migration references.

---

## Technologies Used

| Component | Technology | Purpose |
|---|---|---|
| Backend | Python 3.10, FastAPI, Uvicorn | Auth, API, AI queue, uploads, QR/Ecopoint |
| Database | PostgreSQL 15+, psycopg | Operational data source of truth |
| AI/ML | TensorFlow 2.13, Keras, MobileNetV2 | Waste classification |
| Frontend | React CRA, JavaScript, React Router | Admin web application |
| UI and charts | Chart.js, react-chartjs-2, Phosphor Icons | Dashboard, KPI, chart and icon system |
| Map | Leaflet on web, WebView/SVG map support on mobile | Campus bin station map |
| Mobile | Expo, React Native, Android APK | Student and volunteer app |
| QR | JSON QR payload v1, react-native-qrcode-svg, qrcode.react | Station QR and submission QR |
| Uploads | FastAPI multipart + local static files | Avatar, profile photo, proof and prediction images |
| Deployment | Native Windows batch scripts | Laptop server setup without Docker/WSL2 |
| Testing | Pytest, Jest, React Testing Library, node:test, TypeScript | Backend, web and mobile verification |

---

## Features

### Admin Authentication

- Backend email/password login.
- JWT bearer token stored by web/mobile clients.
- Admin-only access using `users.role = admin` and `users.status = active`.
- Student accounts register as active.
- Volunteer accounts register as pending and require admin approval.
- Password change requires the current password.

### Dashboard

- KPI cards for scans, pending approvals, feedback, bin attention and Ecopoint.
- Charts for scans, points, waste groups, feedback and bin status.
- Dashboard data loads from PostgreSQL through FastAPI.
- Polling keeps important pages refreshed without Supabase realtime.

### Scans and AI Review

- List AI predictions from upload, camera or mobile.
- Show class, confidence, bin group, user, bin and status.
- Approve or reject scan records.
- AI tester uses queue first: `POST /predict/jobs`, then polls `GET /predict/jobs/{job_id}`.
- Fallback direct endpoint `POST /predict` remains available.

### Users, Classes, and Departments

- Manage students, volunteers, teachers and admins from PostgreSQL profiles.
- Search and filter by role, class/group, points and status.
- Lock/unlock users.
- Approve pending volunteers.
- Manual "add user" UI is intentionally removed; users register from app or are imported/bootstraped through backend scripts.

### Bins and QR Stations

- Manage station ID, name, bin group, location, building, floor, QR code, status and capacity.
- Station QR uses Eco-loop JSON payload v1.
- Admin map supports marker location editing.
- Mobile map reads the same backend coordinates.
- Stations missing `map_x/map_y` remain in lists but are not drawn as map markers.

### Ecopoint

- Admin page is organized into focused tabs: overview, manual points, point rules, reward products, recycling submissions, reward redemptions and leaderboard.
- Overview shows Ecopoint KPIs, top students and pending recycling work without mixing every table into one long screen.
- Configure point rules for waste groups from the dedicated point-rule tab.
- Award manual points from the manual-points tab and keep point history visible for audit.
- Manage reward categories and reward products from the reward product catalog tab.
- Reward redemption history and reward QR batches are stored in PostgreSQL and are only reviewed/confirmed from admin; admins do not create reward redemptions manually on the Ecopoint page.
- Points are awarded through backend transaction/RPC-style logic, not directly by the client.
- QR flow blocks expired, reused, wrong-station and invalid tokens.

### Feedback

- Students can submit feedback from the mobile app.
- Admin can filter feedback by status, priority, station and query.
- Admin can update status and notes.
- Unresolved feedback appears in operational views.

### Reports

- Filter by date range, building and bin group.
- Summarize scans, points, feedback and bin status.
- Export report data from PostgreSQL-backed admin data.

### AI Tester

- Upload image or use camera in web admin.
- Health-check backend before sending image.
- Queue endpoint avoids timeout when many devices submit images.
- Successful AI result can be saved as a `predictions` row.

### Model Settings

- Display MobileNetV2 model information.
- Show 10 AI classes.
- Configure confidence warning threshold.
- AI class labels are shown in Vietnamese for users.

### Avatar Presets and Personal Photos

- Admin manages avatar presets with only three fields: avatar code, avatar name and uploaded image.
- Uploaded images are served from backend local uploads.
- In the mobile profile, students and volunteers choose an admin-provided preset, take a photo or pick one from the library.
- Personal photos are cropped to a square, reduced to at most 512 px and re-encoded without metadata such as GPS position. They are stored in `uploads/profile-photos/`; the previous personal photo is deleted when it is replaced or removed.
- Personal photos are visible to other users on the leaderboard. On `#/users` an admin can view a personal photo and remove it with a reason of 3 to 500 characters; the removal is written to the audit log and the user receives a notification.

---

## Deployment and Local URLs

The project can run in five modes:

- **Native server mode** for a laptop that runs PostgreSQL + backend + web without Docker.
- **LAN server mode** for phones and computers on the same Wi-Fi, started with one file: [`start_lan_server.bat`](#lan-server-one-file).
- **Domain server mode** for phones and computers on any network, on your own domain with addresses that never change: [`start_domain_server.bat`](#domain-server-one-file).
- **Local developer mode** for separate backend/frontend commands.
- **Public demo mode** through temporary Cloudflare quick tunnels.

| Service | Local URL |
|---|---|
| Frontend admin | `http://127.0.0.1:3002/#/dashboard` |
| Login page | `http://127.0.0.1:3002/#/login` |
| Backend API | `http://127.0.0.1:8000` |
| Backend docs | `http://127.0.0.1:8000/docs` |
| DB health | `http://127.0.0.1:8000/api/health/db` |
| AI predict endpoint | `http://127.0.0.1:8000/predict` |
| AI queue endpoint | `http://127.0.0.1:8000/predict/jobs` |
| AI queue health | `http://127.0.0.1:8000/predict/queue` |

For Android Studio Emulator on the same laptop:

```text
http://10.0.2.2:8000
```

For real Android devices in the same Wi-Fi:

```text
http://<LAPTOP_SERVER_LAN_IP>:8000
```

---

## Installation and Setup

### Prerequisites

- Git
- Python 3.10 for backend runtime. `setup_server_full.bat` installs it through `winget` or downloads the official Python 3.10.11 installer.
- Node.js 18+ and npm for web runtime
- PostgreSQL native for the database. `setup_server_full.bat` installs PostgreSQL 15 on older Windows when needed.
- Android Studio for emulator/APK testing, or Android command-line SDK installed by `setup_public_release.bat` when APK build is enabled.
- Optional: Ollama with `llama3` for local chatbot responses

### Native Windows Server Setup

From the project root:

```bat
setup_server_full.bat
```

Run it as Administrator on the laptop server. It checks and installs Python, Node.js, PostgreSQL native and cloudflared, initializes `.runtime\DATABASE_URL.txt`, opens firewall ports `3002` and `8000`, starts backend/web in separate windows and bootstraps the admin account. It does not require Docker, WSL2 or Android Studio.

Default admin:

```text
admin@school.edu.vn / 123456
```

UAT/demo data seeded with `backend/local_db/seed_utehy_demo_data.py` uses:

```text
admin@utehy.edu.vn / 123456
```

Override admin before setup:

```bat
set ADMIN_EMAIL=admin@example.com
set ADMIN_NAME=Eco-loop Admin
set ADMIN_PASSWORD=your-password
setup_server_full.bat
```

### LAN Server (one file)

To let every phone and computer on the same Wi-Fi/LAN use one PC as the server, double-click `start_lan_server.bat`, or run it from the project root:

```bat
start_lan_server.bat
```

It needs no `set` commands. It:

1. Finds the LAN address of the PC. It reuses the address of the last run while the PC still has it.
2. Installs Python 3.10, Node.js and PostgreSQL if they are missing.
3. Opens the web and API ports in Windows Firewall for private network addresses only. Windows asks once; choose **Yes**.
4. Prepares PostgreSQL and asks for an admin email and password only when the database has no active admin.
5. Starts the API and the web in two windows and waits until both answer on the LAN address.
6. Prints the web address, the API address and the command that builds the phone app for this server.

No public tunnel is opened. The first run can take 10-20 minutes because it downloads the libraries. Keep both windows open and do not let the PC sleep.

If the PC has several networks and the wrong one is chosen, pass the address:

```bat
start_lan_server.bat 192.168.1.20
```

Give the PC a fixed IP address in the router. The address is built into the phone app, so a new address means a new APK:

```bat
build_apk_from_api.bat http://192.168.1.20:8000
```

Limits:

- Browsers allow the camera only on `https://` or `localhost`, so camera features of the web admin work on the server PC but not on other computers in the LAN. The phone app is not affected.
- Traffic in the LAN is plain HTTP. Use it on a network you trust.
- The firewall rules stay after the server is closed. When the PC is no longer the server, remove them in an Administrator PowerShell:

```powershell
Remove-NetFirewallRule -DisplayName "Eco-loop Campus LAN *"
```

### Domain Server (one file)

To let phones and computers on **any network** (4G, home Wi-Fi, another school) use one PC as the server, use your own domain with a named Cloudflare Tunnel. The addresses never change, so the phone app is built only once.

Before the first run, once:

1. Buy a domain anywhere, for example `example.com`.
2. Create a free account on [dash.cloudflare.com](https://dash.cloudflare.com), choose **Add a domain** and enter the domain.
3. Copy the two nameservers Cloudflare shows into the control panel of the shop that sold the domain. If the domain already runs a website or email, check first that Cloudflare imported all its DNS records.
4. Wait until Cloudflare shows the domain as **Active**. This takes minutes, sometimes hours.

Then double-click `start_domain_server.bat` on the server PC, or run it from the project root:

```bat
start_domain_server.bat
```

It:

1. Asks for the domain and suggests `eco.example.com` for the web and `eco-api.example.com` for the API.
2. Installs Python 3.10, Node.js, PostgreSQL and cloudflared if they are missing.
3. Opens the Cloudflare page in the browser. Log in, choose the domain and press **Authorize**. Then it creates the tunnel and the two addresses, and deletes the certificate that can manage the account.
4. Prepares PostgreSQL and asks for an admin email and password only when the database has no active admin.
5. Starts the API and the web on `127.0.0.1` only. No router port and no firewall rule is needed.
6. Stops until every admin that still has the default password gets a new one, and warns about other accounts with it. Only then it opens the tunnel.
7. Opens both addresses through the Internet and tells what is wrong when one does not answer.

Build the phone app once, with the API address it prints:

```bat
build_apk_from_api.bat https://eco-api.example.com
```

Later, for example after a reboot, run `start_domain_server.bat` again. It does not ask for the names or the login again and keeps the same addresses. Keep the three windows (API, Web, Tunnel) open and do not let the PC sleep: when this PC is off, the addresses do not answer.

Other names can be given directly:

```bat
start_domain_server.bat example.com web api
```

Notes:

- Use one level below the domain (`eco.example.com`, not `eco.school.example.com`): the free Cloudflare certificate covers only that.
- When an address already exists in Cloudflare, the script changes it only after you type `GHI DE`.
- `/docs`, `/redoc`, `/openapi.json`, `/db/health` and `/chat` have no login, so the tunnel hides them. They still work on the server PC.
- Photos in the app open without a login for anyone who has their link. The links are long and random, so do not post them in public.
- The API does not limit wrong password attempts. Use strong passwords. In Cloudflare, **Security > WAF > Rate limiting rules** can limit requests to `/api/auth/login`.
- In Cloudflare, turn on **SSL/TLS > Edge Certificates > Always Use HTTPS**. Leave **Under Attack Mode** and **Bot Fight Mode** off for this domain, because the phone app cannot pass their browser check.
- On this PC do not start `start_backend.bat` or `start_frontend.bat` on their own: they also open a temporary public address that skips the password check and does not hide these paths. Run `start_domain_server.bat` again instead; it closes such addresses.
- `.runtime\cloudflare` holds the key of the tunnel. Do not share it, and do not copy `.runtime` to a second running server: Cloudflare would split the visitors between both PCs.
- To move the server to another PC, close it on the old PC, run the file on the new PC with the same domain and type `GHI DE` when asked. The APK stays valid, but the database and `backend\uploads` must be moved separately.
- To stop using the domain, close the three windows, then delete the tunnel in **Zero Trust > Networks > Tunnels** and its two DNS records.

### Docker Compose Setup

```bat
start_docker.bat
```

This is optional legacy/dev convenience for machines that support Docker. The main laptop-server path is native `setup_server_full.bat`.

This uses:

```powershell
docker compose --env-file .env.docker up --build
```

The Docker stack includes:

- `postgres`: PostgreSQL 17 with persistent volume `ecoloop_postgres_data`.
- `backend`: FastAPI + TensorFlow + upload volume.
- `web`: React build served by Nginx on port `3002`.

### Backend Setup

```powershell
cd backend
py -3.10 -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
python -m uvicorn app:app --host 127.0.0.1 --port 8000 --workers 1
```

Backend requires `DATABASE_URL` to point to PostgreSQL. The Windows launcher can prepare/check the local backend runtime:

```bat
start_backend.bat
```

### Frontend Setup

```powershell
cd frontend\eco-loop-campus-admin
npm install
npm start
```

Frontend environment:

```env
REACT_APP_API_URL=http://127.0.0.1:8000
```

### PostgreSQL Setup

Main schema:

```text
backend/local_db/schema.sql
```

Bootstrap admin:

```text
backend/local_db/bootstrap_admin.sql
scripts/bootstrap_local_admin.ps1
scripts/docker_bootstrap_admin.ps1
```

The database starts blank after schema setup. Demo data is separated and is not loaded by native server setup.

### Quick Start Scripts

From project root:

```bat
setup_server_full.bat
start_lan_server.bat
start_domain_server.bat
start_docker.bat
start_backend.bat
start_frontend.bat
```

`start_backend.bat` and `start_frontend.bat` open a public Cloudflare tunnel. Set `ECOLOOP_TUNNEL=0` first to run them without it.

---

## Public Setup with Cloudflare Tunnel

This setup is intended for short demos from another device or network. It exposes:

- FastAPI backend through a public `https://*.trycloudflare.com` URL.
- React admin web through another public `https://*.trycloudflare.com` URL.
- Web build configured to call the public backend URL.

Quick tunnel URLs are temporary. When a tunnel window is closed or restarted, the URL changes. APKs built with the old URL will not call the new backend. For permanent addresses on your own domain use [`start_domain_server.bat`](#domain-server-one-file).

### What the scripts do automatically

- Check and install common Windows runtime dependencies when possible.
- Start FastAPI backend.
- Start Cloudflare tunnel for backend.
- Write `.runtime/api_public_url.txt`.
- Build React admin web with the API public URL.
- Start Cloudflare tunnel for web.
- Write `.runtime/web_public_url.txt`.

### One-command public startup

```bat
scripts\start_laptop_server.bat
```

### Manual public startup

```bat
start_backend.bat
start_frontend.bat
```

### Public API checks

```powershell
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/health/db
Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/predict/queue
```

Then test the public URL:

```powershell
$api = Get-Content .runtime\api_public_url.txt
Invoke-WebRequest -UseBasicParsing "$api/"
Invoke-WebRequest -UseBasicParsing "$api/api/health/db"
Invoke-WebRequest -UseBasicParsing "$api/predict/queue"
```

Expected backend root response:

```json
{"message":"Eco-loop Campus Backend Running"}
```

### Public web checks

```powershell
$web = Get-Content .runtime\web_public_url.txt
Start-Process "$web/#/login"
```

Test these pages:

- `#/dashboard`
- `#/users`
- `#/avatars`
- `#/bins`
- `#/scans`
- `#/ai-test`
- `#/ecopoints`
- `#/feedback`
- `#/reports`

### Mobile APK and emulator setup for public API

APK release path:

```text
dist/ecoloop-campus-mobile-release.apk
```

For Android Studio Emulator local backend:

```env
EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

For real Android device in the same Wi-Fi:

```env
EXPO_PUBLIC_API_URL=http://<LAPTOP_SERVER_LAN_IP>:8000
```

For public tunnel:

```env
EXPO_PUBLIC_API_URL=<api-public-url>
```

For your own domain, which never needs a rebuild:

```env
EXPO_PUBLIC_API_URL=https://eco-api.example.com
```

Rebuild APK whenever `EXPO_PUBLIC_API_URL` changes.

### iOS build (iPhone simulator only)

There is no installable iPhone app yet. The workflow "iOS simulator" (`.github/workflows/ios-simulator.yml`) builds the app on a GitHub Mac, starts a throwaway backend with demo data, walks through the app on two simulated iPhones and keeps the screenshots for 30 days as `screenshots-iphone-16-pro` and `screenshots-iphone-se`.

It runs on every push to a `feat/ios-...` branch that changes the mobile app, the backend or `scripts/ios`, or by hand from the Actions tab once the workflow is on `main`.

On a Mac with Xcode, CocoaPods, Node, Python 3.10, Java 17 and [Maestro](https://maestro.mobile.dev):

```bash
bash scripts/ios/build_simulator_app.sh
bash scripts/ios/start_backend.sh
bash scripts/ios/take_screenshots.sh "iPhone 16 Pro" "18.5"
```

Installing on a real iPhone needs an Apple Developer account and a signed build. A simulator has no camera, so scanning a QR code and taking a photo can only be checked on a real phone.

### Security notes

- Do not commit `.env`, `.env.docker`, `.runtime`, logs or secrets.
- Keep `AUTH_SECRET` private.
- Do not expose PostgreSQL port `5432` to the public internet.
- For a long-running public server use `start_domain_server.bat`. A quick tunnel is not stable enough for a permanent APK API URL.

### Troubleshooting public startup

| Problem | Fix |
|---|---|
| Web opens but AI fails | Start backend first, verify `/predict/queue`, rebuild/restart frontend with the correct API URL |
| `.runtime\api_public_url.txt` missing | Backend tunnel is not ready or Cloudflare is blocked |
| Docker command missing | Ignore it for native setup. Docker is only needed for `start_docker.bat` |
| WSL2 unavailable | Use `setup_server_full.bat`; native setup does not require WSL2 |
| PostgreSQL missing | Run `setup_server_full.bat` as Administrator so it can install PostgreSQL native |
| Android SDK missing | Use `setup_public_release.bat` with `SETUP_BUILD_APK=1`; it downloads Android command-line SDK and JDK 17 |
| Backend cannot reach DB | Check `DATABASE_URL` and `/api/health/db` |
| APK cannot call backend in emulator | Use `http://10.0.2.2:8000`, not `127.0.0.1` |
| Real phone cannot call backend | Start the server with `start_lan_server.bat`, build the APK with the address it prints, and keep the phone on the same Wi-Fi |
| Quick tunnel URL expired | Restart tunnel and rebuild APK if APK uses public URL, or move to `start_domain_server.bat` |
| Own domain shows Cloudflare error 1033 or 530 | The server PC is off or the Tunnel window is closed. Run `start_domain_server.bat` again |
| Own domain shows error 502 | The tunnel works but the API or web window is closed. Run `start_domain_server.bat` again |
| Own domain shows a certificate error | Cloudflare is still preparing the certificate of a new domain. Wait, up to 24 hours, and check that the name has only one level below the domain |
| Web on the own domain works but the app does not | Turn off **Under Attack Mode** and **Bot Fight Mode** in Cloudflare, and build the APK with the `https://` API address |
| Tunnel window cannot connect | The network blocks outgoing port 7844. Use another network or ask its administrator to open it |

---

## Usage

1. Start the server with `setup_server_full.bat`.
2. Open `http://127.0.0.1:3002/#/login`.
3. Sign in with an admin account from the backend `users` table.
4. Create operating data: avatar presets, bins/stations, waste types, rewards and missions.
5. Student registers or logs in on the mobile app.
6. Student scans a station QR and creates a recycling submission QR.
7. Volunteer registers, waits for admin approval, logs in and selects duty station.
8. Volunteer scans the student submission QR, uploads proof and confirms/rejects/reviews.
9. Student receives points after confirmation.
10. Admin checks submissions, scan logs, proof images, point history and reports on the web.

---

## Project Structure

```text
Eco-loop-Campus/
  backend/
    app.py
    Dockerfile
    requirements.txt
    local_db/
      schema.sql
      bootstrap_admin.sql
      init_local_postgres.ps1
      import_students_12523w4.py
    model/
      mobilenetv2_model.h5
      mobilenetv3_model.keras
    uploads/
  frontend/
    eco-loop-campus-admin/
      Dockerfile
      nginx.conf
      public/
      src/admin/
      package.json
  ecoloop-campus-mobile/
    ecoloop-campus-mobile/
      android/
      src/
      package.json
  scripts/
    docker_bootstrap_admin.ps1
    ensure_windows_runtime.ps1
    run_cloudflared_tunnel.ps1
    serve_cra_build.js
    server_launcher_common.ps1
    start_domain_server.ps1
    start_lan_server.ps1
    startup_scripts.test.ps1
  dist/
    ecoloop-campus-mobile-release.apk
  docker-compose.yml
  setup_server_full.bat
  start_lan_server.bat
  start_domain_server.bat
  start_docker.bat
  start_backend.bat
  start_frontend.bat
  README.md
```

---

## AI Model and Waste Mapping

Main model file:

```text
backend/model/mobilenetv2_model.h5
```

Additional model file kept for comparison/testing:

```text
backend/model/mobilenetv3_model.keras
```

Model facts:

- Architecture: MobileNetV2 transfer learning.
- Input size: `224x224` RGB image.
- Output: 10-class softmax.
- Backend endpoint normalizes result to `{ "class": string, "confidence": number }`.
- Mobile shows Vietnamese labels for user-facing AI results.

AI classes:

```text
battery, biological, cardboard, clothes, glass, metal, paper, plastic, shoes, trash
```

Mapping to school bin groups:

| AI class | Vietnamese label | Bin group |
|---|---|---|
| `battery` | Pin | Pin / nguy hại |
| `biological` | Rác hữu cơ | Hữu cơ |
| `cardboard` | Bìa carton | Tái chế |
| `clothes` | Quần áo | Còn lại |
| `glass` | Thủy tinh | Tái chế |
| `metal` | Kim loại | Tái chế |
| `paper` | Giấy | Tái chế |
| `plastic` | Nhựa | Tái chế |
| `shoes` | Giày dép | Còn lại |
| `trash` | Rác còn lại | Còn lại |

Important rule: AI does not directly award points. Ecopoint is awarded after volunteer/admin verification.

---

## PostgreSQL Data Model

Current main schema:

```text
backend/local_db/schema.sql
```

Current tables:

| Table | Purpose |
|---|---|
| `users` | User profile, role, group/class, points, status, avatar |
| `avatar_presets` | Admin-managed avatar code, name and image URL |
| `bins` | Bin/station data, QR code, capacity, map coordinates |
| `waste_types` | Waste category, unit and point-per-unit |
| `predictions` | AI scan records and review status |
| `point_rules` | Ecopoint rules by waste class/group |
| `point_history` | Confirmed point transactions |
| `feedback` | Student feedback and admin handling notes |
| `settings` | Model threshold and metadata |
| `rewards` | Reward catalog |
| `missions` | Mission catalog |
| `user_missions` | Student mission progress |
| `reward_redemptions` | Reward redemption requests |
| `recycling_submissions` | Student QR submission transactions |
| `qr_scan_logs` | Volunteer QR scan result logs |
| `proof_images` | Proof images for volunteer verification |

Demo seed is separated from production schema:

```text
frontend/eco-loop-campus-admin/supabase/demo_seed.sql
```

Student roster import script:

```text
backend/local_db/import_students_12523w4.py
```

---

## Mobile App Direction

The mobile app already targets the Eco-loop Campus operation-first model and talks to the FastAPI backend.

### Student App

- Register/login through backend Auth.
- View Ecopoint wallet, missions, rewards, leaderboard and history.
- Scan station QR to select the correct bin automatically.
- Create a one-time submission QR with expiry.
- Use AI suggestion for waste classification.
- View campus map with backend station coordinates.
- Change avatar: pick an admin-provided preset, take a photo or choose one from the library.
- Change password and submit feedback.

### Volunteer App

- Register as volunteer and wait for admin approval.
- Login only after admin approval.
- Select duty station.
- Scan student submission QR.
- Handle anti-fraud results: `SUCCESS`, `EXPIRED`, `ALREADY_USED`, `INVALID_TOKEN`, `WRONG_STATION`.
- Upload proof image.
- Confirm, reject or request review.
- Review scan history and profile.

### QR Anti-Fraud Rules

- QR token must be one-time and time-limited.
- QR token must not contain editable point/user data.
- Submission QR payload uses Eco-loop JSON v1.
- Every scan creates a log.
- Client does not update `users.points` directly.
- Point confirmation requires a valid scan and proof image.

---

## Future Scope

- Limit repeated wrong passwords on the login API.
- Add database backup/restore scripts for laptop server migration.
- Add production HTTPS reverse proxy.
- Add Redis/Celery if AI traffic exceeds the in-memory queue design.
- Add richer admin audit logs.
- Add batch recycling partner/sponsor management.
- Add offline-friendly mobile queue for weak network locations.
- Convert model to TensorFlow Lite if on-device inference becomes the primary path.

---

## Testing

Backend:

```powershell
backend\.venv\Scripts\python.exe -m pytest -q
```

Frontend:

```powershell
npm --prefix frontend\eco-loop-campus-admin test -- --watchAll=false --runInBand
npm --prefix frontend\eco-loop-campus-admin run build
```

Mobile:

```powershell
npm --prefix ecoloop-campus-mobile\ecoloop-campus-mobile test
npm --prefix ecoloop-campus-mobile\ecoloop-campus-mobile run typecheck
```

Startup scripts:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\startup_scripts.test.ps1
```

Docker checks:

```powershell
docker compose --env-file .env.docker config
docker compose --env-file .env.docker ps
docker compose --env-file .env.docker logs -f backend
```

Docker checks are optional and only apply to `start_docker.bat`.

Manual E2E checklist:

1. Admin logs in.
2. Admin creates station, waste type, avatar, reward and mission.
3. Student logs in and scans station QR.
4. Student creates submission QR.
5. Volunteer scans submission QR.
6. Volunteer uploads proof and confirms.
7. Student points increase.
8. Web admin shows submission, proof, scan log and point history.

---

## Credits and Acknowledgements

- **AI model:** MobileNetV2 waste classification.
- **Backend:** FastAPI + PostgreSQL.
- **Frontend:** React admin web.
- **Mobile:** Expo / React Native Android app.
- **Deployment:** Native Windows laptop server.

### Team Members

- Phạm Thanh Hương (11425064)
- Nguyễn Phương Thảo (11425159)
- Đào Minh Quang (10123264)
- Phan Văn Khánh (12523037)
