// ─────────────────────────────────────────────────────────────
//  agent.js  –  Student Activity Agent (Zero Native Modules)
//  Uses PowerShell to get idle time + active window on Windows
//  Only requires: socket.io-client
// ─────────────────────────────────────────────────────────────

const { io }           = require('socket.io-client');
const { execFileSync } = require('child_process');
const readline         = require('readline');
const os               = require('os');
const cfg              = require('./config');
const { classify }     = require('./classifier');

// Stable ID from hostname
const STUDENT_ID = os.hostname().replace(/[^a-zA-Z0-9]/g, '_').toLowerCase();

// ── PowerShell probe (EncodedCommand avoids escaping/newline bugs) ──
const PROBE_SCRIPT = `
$ProgressPreference = 'SilentlyContinue'
$ErrorActionPreference = 'Stop'
Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class EngageTrackProbe {
    [DllImport("user32.dll")]
    static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);
    [StructLayout(LayoutKind.Sequential)]
    struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
    [DllImport("user32.dll")]
    public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")]
    public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);

    public static uint GetIdleMs() {
        LASTINPUTINFO info = new LASTINPUTINFO();
        info.cbSize = (uint)Marshal.SizeOf(info);
        GetLastInputInfo(ref info);
        return unchecked((uint)Environment.TickCount - info.dwTime);
    }
}
"@
$idle = [EngageTrackProbe]::GetIdleMs()
$hwnd = [EngageTrackProbe]::GetForegroundWindow()
$sb = New-Object System.Text.StringBuilder 256
[EngageTrackProbe]::GetWindowText($hwnd, $sb, 256) | Out-Null
$pid2 = [uint32]0
[EngageTrackProbe]::GetWindowThreadProcessId($hwnd, [ref]$pid2) | Out-Null
$procName = ''
if ($pid2 -ne 0) {
    $proc = Get-Process -Id $pid2 -ErrorAction SilentlyContinue
    if ($proc) { $procName = $proc.Name }
}
"$idle|$procName|$($sb.ToString())"
`.trim();

const PROBE_ENCODED = Buffer.from(PROBE_SCRIPT, 'utf16le').toString('base64');
let loggedProbeError = false;

/**
 * Sample system idle time + active foreground window in a single PowerShell call.
 */
function sampleActivity() {
  if (process.platform !== 'win32') {
    return { idleMs: 0, appName: '', title: '' };
  }
  try {
    const output = execFileSync(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-EncodedCommand', PROBE_ENCODED],
      { timeout: 8000, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    ).trim();
    const lines = output.split(/\r?\n/).filter(Boolean);
    const lastLine = lines[lines.length - 1] || '';
    const [idleStr, appName, ...titleParts] = lastLine.split('|');
    const idleMs = parseInt(idleStr, 10);
    return {
      idleMs: Number.isNaN(idleMs) ? 0 : idleMs,
      appName: appName || '',
      title: titleParts.join('|') || '',
    };
  } catch (err) {
    if (!loggedProbeError) {
      console.log(`  ! Window/idle probe warning: ${err.message}`);
      loggedProbeError = true;
    }
    return { idleMs: 0, appName: '', title: '' };
  }
}

// ── Prompt helper ─────────────────────────────────────────────
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
function prompt(q) { return new Promise(r => rl.question(q, r)); }

// ── Main ──────────────────────────────────────────────────────
async function main() {
  const serverUrl = `http://${cfg.SERVER_IP}:${cfg.SERVER_PORT}`;

  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║   EngageTrack — Student Agent                    ║');
  console.log('╚══════════════════════════════════════════════════╝');
  console.log(`  Computer ID : ${STUDENT_ID}`);
  console.log(`  Server      : ${serverUrl}\n`);

  const name = await prompt('  Enter your Full Name : ');
  const seat = await prompt('  Enter your Seat No.  : ');
  rl.close();

  const studentName = name.trim() || STUDENT_ID;
  const studentSeat = seat.trim() || '—';
  const studentId   = `${STUDENT_ID}_${studentName.replace(/\s+/g, '').toLowerCase()}`;

  console.log(`\n  Hello, ${studentName}! Connecting to ${serverUrl}…\n`);

  let heartbeatTimer = null;
  let lastState = null;

  const socket = io(serverUrl, {
    reconnectionDelay:    2000,
    reconnectionAttempts: Infinity,
  });

  function sendHeartbeat() {
    if (!socket.connected) return;
    const { idleMs, appName, title } = sampleActivity();
    const state = classify(idleMs, appName, title);

    if (state !== lastState) {
      const emoji = { active: '🟢', idle: '🟡', 'off-task': '🔴' }[state] ?? '⚪';
      console.log(`  ${emoji} ${state.toUpperCase().padEnd(8)} | ${appName || '—'} | idle ${Math.round(idleMs / 1000)}s`);
      lastState = state;
    }

    socket.emit('agent:heartbeat', {
      studentId,
      name: studentName,
      seat: studentSeat,
      state,
      activeWindow: `${appName}${title ? ` — ${title}` : ''}`.slice(0, 120),
      idleTime: idleMs,
    });
  }

  socket.on('connect', () => {
    console.log(`  ✓ Connected (${socket.id})`);
    socket.emit('agent:register', { studentId, name: studentName, seat: studentSeat });

    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
    }
    sendHeartbeat();
    heartbeatTimer = setInterval(sendHeartbeat, cfg.HEARTBEAT_INTERVAL_MS);
  });

  socket.on('disconnect', (r) => {
    if (heartbeatTimer) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    console.log(`  ✗ Disconnected: ${r}. Reconnecting…`);
  });

  socket.on('connect_error', (e) => {
    console.log(`  ✗ Cannot reach server: ${e.message}`);
    console.log(`    Check SERVER_IP/SERVER_PORT in agent/.env (current: ${serverUrl})`);
  });
}

main().catch(console.error);
