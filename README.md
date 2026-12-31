# EngageTrack — Real-Time Student Engagement Monitor

A real-time student engagement monitoring system that tracks student activity and visualizes engagement levels (`Active` / `Idle` / `Off-task` / `Disconnected`) through an interactive web dashboard over localhost or a local LAN/Wi-Fi network.

---

## Project Structure

```text
Real-Time-Student-Engagement-Monitoring-Dashboards/
├── backend/     ← Express + Socket.IO server (runs on Faculty PC, serves frontend/dist)
│   └── .env     ← PORT, HOST
├── agent/       ← Windows student agent (runs on Student PC)
│   └── .env     ← SERVER_IP, SERVER_PORT, heartbeat & idle thresholds
└── frontend/    ← React + Vite web dashboard (built into frontend/dist)
    └── .env     ← Optional VITE_SERVER_URL override
```

---

## Prerequisites

- **Node.js v18+** on both PCs ([nodejs.org](https://nodejs.org))
- For the 2-PC setup: both PCs on the **same Wi-Fi/LAN** network (and not isolated by guest/college Wi-Fi AP isolation)
- Note: The student agent uses Windows PowerShell (`GetLastInputInfo` / `GetForegroundWindow`) with **zero native npm modules** (`socket.io-client` only).

---

## `.env` Configuration Reference

| File | Purpose | Key Settings |
|---|---|---|
| `backend/.env` | Faculty server bind address & port | `PORT=3001`, `HOST=0.0.0.0` |
| `agent/.env` | Student agent target server & thresholds | `SERVER_IP=192.168.1.6` (or `127.0.0.1` on same PC), `SERVER_PORT=3001` |
| `frontend/.env` | Optional override for Socket.IO URL | Leave `VITE_SERVER_URL=` blank so the UI auto-connects to the host serving it |

> **Important:** Ignore VPN/virtual adapters (like `ProTUN`, `WSL`, `VirtualBox`, `Docker`). Use the **Wi-Fi** or **Ethernet** IPv4 address shown by `ipconfig`.

---

## Option A — Two-PC Setup (1 Faculty PC + 1 Student PC on LAN/Wi-Fi)

### 1. Faculty PC (Server + Dashboard)

Open PowerShell in the project folder:

```powershell
# 1. Install dependencies (first time only)
cd backend
npm install
cd ..\frontend
npm install
npm run build
cd ..

# 2. Allow inbound connections on port 3001 (Run PowerShell as Administrator)
netsh advfirewall firewall add rule name="EngageTrack" dir=in action=allow protocol=TCP localport=3001

# 3. Start the backend server (also serves the built frontend)
cd backend
node server.js
```

When the server starts, note the **Wi-Fi / Ethernet** URL printed under `All detected IPv4 interfaces` (for example `http://192.168.1.6:3001`).

Open the Faculty Dashboard in your browser:
- On the Faculty PC: `http://localhost:3001`
- Select **Faculty** and enter your name.

> **Tip:** If you are running a VPN (e.g., ProtonVPN/ProTUN), either turn it off or make sure you share the **Wi-Fi/Ethernet** IP, not the VPN IP.

### 2. Student PC (Connectivity Check + Agent)

First verify the Student PC can reach the Faculty PC by opening this in a browser on the Student PC:

```text
http://<FACULTY_IP>:3001/api/health
```

It should return `{"status":"ok",...}`. If it times out, check Windows Firewall on the Faculty PC and verify both PCs are on the same non-isolated network.

Then configure and start the agent on the Student PC:

1. Edit `agent/.env` on the Student PC:
   ```env
   SERVER_IP=<FACULTY_IP>
   SERVER_PORT=3001
   ```
2. Double-click `agent\start.bat` (or run `node agent.js` inside `agent/`).
   - First run installs `socket.io-client` automatically.
   - Enter the student's **Full Name** and **Seat No.**
3. *(Optional)* To view their own status, the student opens `http://<FACULTY_IP>:3001` in their browser, selects **Student**, and enters the **same Name and Seat No.**

---

## Option B — Single-PC Test (Student + Faculty on `localhost`)

1. Set `SERVER_IP=127.0.0.1` in `agent/.env`.
2. Start the server (after running `npm run build` in `frontend/` once):
   ```powershell
   cd backend
   node server.js
   ```
3. In a second terminal, run the student agent:
   ```powershell
   cd agent
   node agent.js
   ```
4. Open `http://localhost:3001` in your browser, pick **Faculty**, and enter your name. The student appears within 5 seconds.

*(Optional dev mode with hot reload: keep `backend/node server.js` running, run `npm run dev` inside `frontend/`, and open `http://localhost:5173`. `vite.config.js` proxies `/api` and `/socket.io` to `http://localhost:3001`.)*

---

## Color Coding

| Color | State | Meaning |
|---|---|---|
| Green | Active | Working in VS Code, terminal, compiler, or other non-distracting app |
| Yellow | Idle | No keyboard/mouse input for 2+ minutes (`IDLE_THRESHOLD_MS`) |
| Red | Off-task | Idle 5+ minutes (`OFFTASK_THRESHOLD_MS`), or browser title matches distraction keywords |
| Grey | Disconnected | Agent stopped or lost connection |

---

## Customization

- **Tracked apps / distraction keywords:** Edit `CODING_APPS` and `OFFTASK_TITLE_KEYWORDS` in `agent/classifier.js`.
- **Thresholds & server address:** Edit `agent/.env` (loaded automatically by `agent/config.js`).
- **Backend port:** Edit `PORT` in `backend/.env` and update `SERVER_PORT` in `agent/.env` to match.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Agent prints `Cannot reach server` | Verify `SERVER_IP` and `SERVER_PORT` in `agent/.env`. Test `http://<FACULTY_IP>:3001/api/health` from the Student PC browser. |
| Student PC can't reach `api/health` | Run the firewall rule command on the Faculty PC (as Admin), confirm both PCs are on the same LAN/Wi-Fi (not a guest/AP-isolated network), and use the Wi-Fi IP instead of any VPN IP. |
| Dashboard shows blank page or `Cannot GET /` | Run `cd frontend && npm install && npm run build`, then restart `node server.js` inside `backend/`. |
| Student View stuck on "Waiting for agent data…" | Enter the same Name (and Seat No., if provided) in the browser as in `agent/start.bat`. |
| Port 3001 already in use | Change `PORT` in `backend/.env` and `SERVER_PORT` in `agent/.env`. |
| Students disappear after server restart | Expected — `backend/studentManager.js` stores session data in memory. |
