"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { initializeApp, getApps } from "firebase/app";
import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut,
} from "firebase/auth";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);
const ADMIN_EMAIL = "rrmctexim@gmail.com";

function formatDate(value) {
  const date = value?.toDate ? value.toDate() : value?._seconds ? new Date(value._seconds * 1000) : value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "--";
  return date.toLocaleString("en-IN");
}

function formatPrice(value) {
  return new Intl.NumberFormat("en-IN").format(Number(value || 0));
}

function rateLabel(type) {
  return {
    silver_mcx_buy: "Silver MCX Buy",
    silver_mcx_sell: "Silver MCX Sell",
    gold_mcx_buy: "Gold MCX Buy",
    gold_mcx_sell: "Gold MCX Sell",
  }[type] || type;
}

function conditionLabel(condition) {
  return condition === "below_equal" ? "≤" : "≥";
}

async function apiFetch(path, token, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      ...(options.headers || {}),
    },
    cache: "no-store",
  });
  return res.json();
}

export default function SecurityAdminPage() {
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState(ADMIN_EMAIL);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [devices, setDevices] = useState([]);
  const [resetRequests, setResetRequests] = useState([]);
  const [targetAlerts, setTargetAlerts] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [notificationSettings, setNotificationSettings] = useState(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [deviceLoading, setDeviceLoading] = useState(false);
  const [alertLoading, setAlertLoading] = useState(false);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState({});

  useEffect(() => {
    return onAuthStateChanged(auth, (currentUser) => setUser(currentUser));
  }, []);

  const filteredDevices = useMemo(() => devices, [devices]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  async function getToken() {
    if (!auth.currentUser) throw new Error("Admin login required");
    return auth.currentUser.getIdToken();
  }

  async function loadDevices(searchTerm = debouncedSearch) {
    if (!auth.currentUser) return;
    setDeviceLoading(true);
    try {
      const token = await getToken();
      const params = new URLSearchParams();
      const cleanSearch = String(searchTerm || "").trim();
      if (cleanSearch) params.set("search", cleanSearch);
      const queryString = params.toString();
      const data = await apiFetch(`/api/device-manager${queryString ? `?${queryString}` : ""}`, token);
      if (data.success) {
        setDevices(data.devices || []);
        // Only the default (no-search) view returns the locked-out list.
        if (data.resetRequests) setResetRequests(data.resetRequests);
      }
    } catch (err) {
      setMessage(err.message || "Unable to load devices");
    } finally {
      setDeviceLoading(false);
    }
  }

  async function loadTargetAlerts() {
    if (!auth.currentUser) return;
    setAlertLoading(true);
    try {
      const token = await getToken();
      const data = await apiFetch("/api/target-alerts/admin", token);
      if (data.success) setTargetAlerts(data.alerts || []);
    } catch (err) {
      setMessage(err.message || "Unable to load target alerts");
    } finally {
      setAlertLoading(false);
    }
  }

  async function loadFeedback() {
    if (!auth.currentUser) return;
    setFeedbackLoading(true);
    try {
      const token = await getToken();
      const data = await apiFetch("/api/feedback/admin", token);
      if (data.success) setFeedback(data.feedback || []);
    } catch (err) {
      setMessage(err.message || "Unable to load feedback");
    } finally {
      setFeedbackLoading(false);
    }
  }

  async function loadNotificationSettings() {
    if (!auth.currentUser) return;
    setNotificationLoading(true);
    try {
      const token = await getToken();
      const data = await apiFetch("/api/notifications/settings", token);
      if (data.success) setNotificationSettings(data.settings || {});
    } catch (err) {
      setMessage(err.message || "Unable to load notification settings");
    } finally {
      setNotificationLoading(false);
    }
  }

  async function loadAll() {
    if (!auth.currentUser) return;
    setLoading(true);
    setMessage("");
    try {
      await Promise.all([
        loadDevices(debouncedSearch),
        loadTargetAlerts(),
        loadFeedback(),
        loadNotificationSettings(),
      ]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (user?.email === ADMIN_EMAIL) loadAll();
  }, [user]);

  useEffect(() => {
    if (user?.email === ADMIN_EMAIL) loadDevices(debouncedSearch);
  }, [debouncedSearch, user]);

  async function login(e) {
    e.preventDefault();
    setMessage("");
    try {
      const result = await signInWithEmailAndPassword(auth, email, password);
      if (result.user.email !== ADMIN_EMAIL) {
        await signOut(auth);
        setMessage("This email is not allowed.");
        return;
      }
      setMessage("Login successful.");
    } catch {
      setMessage("Login failed. Check email/password.");
    }
  }

  async function deviceAction(phone, action) {
    setMessage("");
    const loadingKey = `device-${phone}`;
    setActionLoading((prev) => ({ ...prev, [loadingKey]: true }));

    try {
      const token = await getToken();
      const data = await apiFetch("/api/device-manager", token, {
        method: "POST",
        body: JSON.stringify({ phone, action }),
      });

      if (!data.success) {
        throw new Error(data.message || "Action failed");
      }

      setDevices((prev) =>
        prev.map((item) => {
          if (item.phone !== phone) return item;

          if (action === "remove_device") {
            return {
              ...item,
              activeDeviceId: "",
              registeredDevice: "--",
              lastLoginTime: null,
              lastIp: "",
              lastCity: "",
              devices: [],
            };
          }

          if (action === "block") {
            return { ...item, blocked: true };
          }

          if (action === "unblock") {
            return { ...item, blocked: false };
          }

          return item;
        })
      );

      if (action === "remove_device" || action === "dismiss_request") {
        setResetRequests((prev) => prev.filter((item) => item.phone !== phone));
      }

      setMessage(data.message || "Updated");
    } catch (err) {
      setMessage(err.message || "Device action failed");
      loadDevices(debouncedSearch);
    } finally {
      setActionLoading((prev) => {
        const next = { ...prev };
        delete next[loadingKey];
        return next;
      });
    }
  }

  function confirmReset(item) {
    const who = item.name ? `${item.name} (${item.phone})` : item.phone;
    if (window.confirm(`Reset the registered device for ${who}?\n\nTheir next login will link whichever device they use first, so ask them to log in right away.`)) {
      deviceAction(item.phone, "remove_device");
    }
  }

  async function removeTargetAlert(id) {
    setMessage("");
    const loadingKey = `alert-${id}`;
    setActionLoading((prev) => ({ ...prev, [loadingKey]: true }));

    try {
      const token = await getToken();
      const data = await apiFetch(`/api/target-alerts/admin?id=${encodeURIComponent(id)}`, token, {
        method: "DELETE",
      });

      if (!data.success) {
        throw new Error(data.message || "Unable to remove alert");
      }

      setTargetAlerts((prev) => prev.filter((alert) => alert.id !== id));
      setMessage("Target alert removed.");
    } catch (err) {
      setMessage(err.message || "Unable to remove alert");
      loadTargetAlerts();
    } finally {
      setActionLoading((prev) => {
        const next = { ...prev };
        delete next[loadingKey];
        return next;
      });
    }
  }

  async function saveNotifications() {
    setMessage("");
    try {
      const token = await getToken();
      const data = await apiFetch("/api/notifications/settings", token, {
        method: "POST",
        body: JSON.stringify(notificationSettings || {}),
      });
      setMessage(data.success ? "Notification settings saved." : data.message || "Save failed");
      if (data.settings) setNotificationSettings(data.settings);
    } catch (err) {
      setMessage(err.message || "Notification settings save failed");
    }
  }

  if (!user) {
    return (
      <main style={styles.page}>
        <section style={styles.loginCard}>
          <Image src="/logo.png" alt="Ronak Jewellers" width={170} height={170} />
          <h1 style={styles.title}>RJ Security Admin</h1>
          <form onSubmit={login} style={styles.form}>
            <label style={styles.label}>Email</label>
            <input style={styles.input} value={email} onChange={(e) => setEmail(e.target.value)} />
            <label style={styles.label}>Password</label>
            <input style={styles.input} type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button style={styles.primaryButton}>Login</button>
          </form>
          {message ? <p style={styles.message}>{message}</p> : null}
        </section>
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <section style={styles.shell}>
        <div style={styles.header}>
          <div>
            <h1 style={styles.title}>Security & User Tools</h1>
            <p style={styles.subtitle}>Device Manager, Notifications, Target Alerts and Feedback</p>
          </div>
          <div style={styles.headerActions}>
            <a href="/rj3895bullan-gullan" style={styles.smallButton}>Main Admin</a>
            <button style={styles.smallButton} onClick={loadAll} disabled={loading || deviceLoading || alertLoading || feedbackLoading || notificationLoading}>{loading || deviceLoading || alertLoading || feedbackLoading || notificationLoading ? "Loading..." : "Refresh"}</button>
            <button style={styles.smallButton} onClick={() => signOut(auth)}>Logout</button>
          </div>
        </div>

        {message ? <div style={styles.messageBox}>{message}</div> : null}

        {resetRequests.length > 0 ? (
          <section style={styles.card}>
            <h2>Locked-out dealers ({resetRequests.length})</h2>
            <p style={styles.subtitle}>
              These dealers tried to log in from a device that doesn't match the one linked to their number.
              Reset only after you've confirmed it's really them, for example by calling them.
            </p>
            <div style={styles.tableWrap}>
              {resetRequests.map((item) => {
                const clean = (value) => String(value || "").replace(/\s*\n\s*/g, " ").trim();
                const sameType = clean(item.attemptedLabel) && clean(item.attemptedLabel) === clean(item.registeredLabel);
                return (
                  <div key={item.phone} style={styles.deviceCard}>
                    <div>
                      <strong style={styles.labelSmall}>{item.name || "--"}</strong>
                      <p style={styles.mini}>{item.phone}</p>
                    </div>
                    <div>
                      <span style={styles.labelSmall}>Tried</span>
                      <p style={styles.mini}>{clean(item.attemptedLabel) || "--"}</p>
                      <p style={styles.mini}>Linked: {clean(item.registeredLabel) || "--"}</p>
                      {sameType ? <p style={styles.mini}>Same phone type</p> : null}
                    </div>
                    <div>
                      <span style={styles.labelSmall}>Last attempt</span>
                      <p style={styles.mini}>{formatDate(item.lastAttemptAt)}</p>
                      <p style={styles.mini}>{item.attempts} attempt{item.attempts === 1 ? "" : "s"} · {item.lastCity || item.lastIp || "--"}</p>
                    </div>
                    <div style={styles.actions}>
                      <button style={styles.smallButton} disabled={Boolean(actionLoading[`device-${item.phone}`])} onClick={() => confirmReset(item)}>Reset device</button>
                      <button style={styles.dangerSoftButton} disabled={Boolean(actionLoading[`device-${item.phone}`])} onClick={() => deviceAction(item.phone, "dismiss_request")}>Ignore</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section style={styles.card}>
          <h2>Device Manager</h2>
          <input style={styles.input} placeholder="Search name or mobile number" value={search} onChange={(e) => setSearch(e.target.value)} />
          <h3 style={styles.sectionSubTitle}>{search.trim() ? "Search Results" : "Last 10 Login Devices"}</h3>
          {deviceLoading ? <p style={styles.subtitle}>Loading devices...</p> : null}
          <div style={styles.tableWrap}>
            {filteredDevices.map((item) => (
              <div key={item.phone} style={styles.deviceCard}>
                <div>
                  <strong style={styles.labelSmall}>{item.name || "--"}</strong>
                  <p style={styles.mini}>{item.phone}</p>
                </div>
                <div>
                  <span style={styles.labelSmall}>Device</span>
                  <p style={styles.mini}>{item.registeredDevice || "--"}</p>
                </div>
                <div>
                  <span style={styles.labelSmall}>Last-Login</span>
                  <p style={styles.mini}>{formatDate(item.lastLoginTime)}</p>
                  <p style={styles.mini}>{item.lastIp || "--"}</p>
                </div>
                <div style={styles.actions}>
                  <button style={styles.smallButton} disabled={Boolean(actionLoading[`device-${item.phone}`])} onClick={() => confirmReset(item)}>Reset device</button>
                  {item.blocked ? (
                    <button style={styles.dangerSoftButton} disabled={Boolean(actionLoading[`device-${item.phone}`])} onClick={() => deviceAction(item.phone, "unblock")}>Unblok</button>
                  ) : (
                    <button style={styles.dangerButton} disabled={Boolean(actionLoading[`device-${item.phone}`])} onClick={() => deviceAction(item.phone, "block")}>Block</button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={styles.card}>
          <h2>Notification Settings</h2>
          {notificationLoading && !notificationSettings ? <p style={styles.subtitle}>Loading notification settings...</p> : null}
          {notificationSettings ? (
            <div style={styles.grid}>
              <label style={styles.checkRow}>
                <input
                  type="checkbox"
                  checked={Boolean(notificationSettings.volatilityEnabled)}
                  onChange={(e) => setNotificationSettings((prev) => ({ ...prev, volatilityEnabled: e.target.checked }))}
                />
                High Volatility Notification
              </label>
              <div>
                <label style={styles.label}>Cooldown Minutes</label>
                <input
                  style={styles.input}
                  type="number"
                  min="1"
                  value={notificationSettings.volatilityCooldownMinutes || 10}
                  onChange={(e) => setNotificationSettings((prev) => ({ ...prev, volatilityCooldownMinutes: e.target.value }))}
                />
              </div>
              <div>
                <label style={styles.label}>English Message</label>
                <textarea style={styles.textarea} value={notificationSettings.volatilityMessageEn || ""} onChange={(e) => setNotificationSettings((prev) => ({ ...prev, volatilityMessageEn: e.target.value }))} />
              </div>
              <button style={styles.primaryButton} onClick={saveNotifications}>Save Notification Settings</button>
            </div>
          ) : (
            <p style={styles.subtitle}>Loading notification settings...</p>
          )}
        </section>

        <section style={styles.card}>
          <h2>Target Alerts</h2>
          {alertLoading ? <p style={styles.subtitle}>Loading target alerts...</p> : null}
          {!alertLoading && targetAlerts.length === 0 ? <p style={styles.subtitle}>No active target alerts.</p> : null}
          {targetAlerts.map((alert) => (
            <div key={alert.id} style={styles.rowCard}>
              <div>
                <strong>{alert.name || alert.phone}</strong>
                <p style={styles.mini}>📱 {alert.phone}</p>
              </div>
              <div>
                <strong>{rateLabel(alert.rateType)} {conditionLabel(alert.condition)} ₹{formatPrice(alert.targetRate)}</strong>
                <p style={styles.mini}>Created: {formatDate(alert.createdAt)}</p>
              </div>
              <button style={styles.dangerButton} disabled={Boolean(actionLoading[`alert-${alert.id}`])} onClick={() => removeTargetAlert(alert.id)}>Remove Alert</button>
            </div>
          ))}
        </section>

        <section style={styles.card}>
          <h2>Feedback</h2>
          {feedbackLoading ? <p style={styles.subtitle}>Loading feedback...</p> : null}
          {!feedbackLoading && feedback.length === 0 ? <p style={styles.subtitle}>No feedback yet.</p> : null}
          {feedback.map((item) => (
            <div key={item.id} style={styles.rowCard}>
              <div>
                <strong>{item.name || "User"}</strong>
                <p style={styles.mini}>📱 {item.phone || "--"} · {formatDate(item.createdAt)}</p>
              </div>
              <p style={styles.feedbackText}>{item.message}</p>
            </div>
          ))}
        </section>
      </section>
    </main>
  );
}

const styles = {
  page: {
    minHeight: "100vh",
    background: "radial-gradient(circle at top, #2b2414 0%, #0d0d0d 38%, #050505 100%)",
    color: "#f3d98b",
    fontFamily: "Arial, Helvetica, sans-serif",
    padding: 18,
    boxSizing: "border-box",
  },
  shell: { maxWidth: 1180, margin: "0 auto" },
  loginCard: { maxWidth: 430, margin: "70px auto", background: "rgba(20,20,20,.96)", border: "1px solid rgba(214,180,92,.32)", borderRadius: 24, padding: 24, textAlign: "center" },
  header: { display: "flex", justifyContent: "space-between", gap: 16, alignItems: "center", flexWrap: "wrap", marginBottom: 18 },
  headerActions: { display: "flex", gap: 10, flexWrap: "wrap" },
  title: { margin: 0, color: "#f3d98b" },
  subtitle: { color: "#aaa", marginTop: 6 },
  sectionSubTitle: { color: "#f3d98b", margin: "4px 0 8px", fontSize: 15 },
  form: { marginTop: 18 },
  card: { background: "rgba(255,255,255,.045)", border: "1px solid rgba(214,180,92,.22)", borderRadius: 18, padding: 16, marginBottom: 16 },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 14 },
  tableWrap: { display: "grid", gap: 4, marginTop: 14 },
  deviceCard: { display: "grid", gridTemplateColumns: "1.1fr 1fr 1fr auto", gap: 11, alignItems: "center", border: "1px solid rgba(255,255,255,.08)", borderRadius: 7, padding: 5 },
  rowCard: { display: "grid", gridTemplateColumns: "1fr 1.4fr auto", gap: 12, alignItems: "center", border: "1px solid rgba(255,255,255,.08)", borderRadius: 14, padding: 12, marginTop: 10 },
  actions: { display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" },
  input: { width: "100%", boxSizing: "border-box", background: "#080808", border: "1px solid rgba(214,180,92,.38)", color: "#f3d98b", borderRadius: 12, padding: "12px 13px", margin: "6px 0 12px" },
  textarea: { width: "100%", minHeight: 90, boxSizing: "border-box", background: "#080808", border: "1px solid rgba(214,180,92,.38)", color: "#f3d98b", borderRadius: 12, padding: "12px 13px" },
  label: { color: "#bbb", fontSize: 12, textTransform: "uppercase", letterSpacing: ".08em" },
  labelSmall: { color: "#999", fontSize: 11, textTransform: "uppercase" },
  mini: { margin: "5px 0", color: "#aaa", fontSize: 11 },
  message: { color: "#f3d98b" },
  messageBox: { padding: 12, borderRadius: 12, border: "1px solid rgba(214,180,92,.25)", marginBottom: 14, background: "rgba(214,180,92,.08)" },
  primaryButton: { border: "1px solid rgba(214,180,92,.55)", background: "rgba(214,180,92,.18)", color: "#f3d98b", borderRadius: 12, padding: "12px 14px", fontWeight: 800, cursor: "pointer" },
  smallButton: { textDecoration: "none", border: "1px solid rgba(214,180,92,.35)", background: "rgba(214,180,92,.08)", color: "#f3d98b", borderRadius: 12, padding: "5px 6px", fontWeight: 600, cursor: "pointer" },
  dangerButton: { border: "1px solid rgba(255,120,120,.35)", background: "rgba(120,20,20,.32)", color: "#ffd6d6", borderRadius: 12, padding: "5px 6px", fontWeight: 600, cursor: "pointer" },
  dangerSoftButton: { border: "1px solid rgba(255,210,120,.35)", background: "rgba(214,180,92,.08)", color: "#f3d98b", borderRadius: 12, padding: "5px 6px", fontWeight: 600, cursor: "pointer" },
  checkRow: { display: "flex", alignItems: "center", gap: 8, color: "#f3d98b" },
  feedbackText: { color: "#ddd", whiteSpace: "pre-line", lineHeight: 1.5 },
};
