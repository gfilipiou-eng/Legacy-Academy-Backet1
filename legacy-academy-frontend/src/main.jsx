import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { GoogleOAuthProvider } from '@react-oauth/google'
import './index.css'
import './i18n'
import { installGlobalMobileKeyboardFix } from './utils/visualViewport'
import { installGlobalTouchSound } from './utils/sounds'

installGlobalMobileKeyboardFix();
installGlobalTouchSound();

// Recover gracefully when a new deploy invalidates cached lazy JS chunks on PC/Mac/iOS/Android
if (typeof window !== 'undefined') {
    window.addEventListener('vite:preloadError', () => {
        try {
            const key = '__legacy_chunk_reload__';
            if (!sessionStorage.getItem(key)) {
                sessionStorage.setItem(key, '1');
                window.location.reload();
            }
        } catch {
            window.location.reload();
        }
    });
}

class AppErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, message: '' };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, message: String(error && error.message ? error.message : error) };
    }
    componentDidCatch() {
        // Error captured by recovery UI so no device ever gets stuck on a blank screen
    }
    handleReload = () => {
        try { sessionStorage.removeItem('__legacy_chunk_reload__'); } catch {}
        window.location.reload();
    };
    handleResetAndReload = () => {
        try {
            localStorage.removeItem('cached_posts');
            localStorage.removeItem('cached_messages');
            localStorage.removeItem('cached_users');
            sessionStorage.clear();
        } catch {}
        window.location.reload();
    };
    render() {
        if (!this.state.hasError) return this.props.children;
        return (
            <div style={{
                position: 'fixed', inset: 0, background: '#000', color: '#fff',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                padding: '24px', textAlign: 'center', fontFamily: 'Inter, system-ui, -apple-system, sans-serif', gap: '14px'
            }}>
                <img src="/logo.png?v=20261228a" alt="Legacy" style={{ width: 96, height: 32, objectFit: 'cover' }} />
                <div style={{ fontSize: 18, fontWeight: 700 }}>Something went wrong</div>
                <div style={{ fontSize: 13, color: 'rgba(255,255,255,0.65)', maxWidth: 320, lineHeight: 1.5 }}>
                    Tap below to refresh Legacy and restore your session.
                </div>
                {this.state.message ? (
                    <div style={{ fontSize: 10.5, color: 'rgba(255,255,255,0.35)', maxWidth: 320, lineHeight: 1.4, wordBreak: 'break-word' }}>
                        {this.state.message}
                    </div>
                ) : null}
                <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
                    <button
                        type="button"
                        onClick={this.handleReload}
                        style={{
                            padding: '10px 20px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.2)',
                            background: '#fff', color: '#000', fontWeight: 700, fontSize: 13, cursor: 'pointer'
                        }}
                    >
                        Reload
                    </button>
                    <button
                        type="button"
                        onClick={this.handleResetAndReload}
                        style={{
                            padding: '10px 18px', borderRadius: 999, border: '1px solid rgba(255,255,255,0.22)',
                            background: 'rgba(255,255,255,0.08)', color: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer'
                        }}
                    >
                        Clear Cache
                    </button>
                </div>
            </div>
        );
    }
}

if (import.meta.env.PROD || process.env.NODE_ENV === 'production' || window.location.hostname !== 'localhost') {
    console.log = () => { };
    console.info = () => { };
    console.warn = () => { };
    console.debug = () => { };
    console.error = () => { };
} else {
    // Hide specific uncatchable console errors from external libs
    const originalConsoleError = console.error;
    console.error = (...args) => {
        if (typeof args[0] === 'string' && args[0].includes('Cross-Origin-Opener-Policy')) return;
        originalConsoleError(...args);
    };
}

// Ensure you replace this with your actual Google Client ID from Google Cloud Console
// It should look like: 93245251788-xxxxxxxxxxxxxxxx.apps.googleusercontent.com
const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "93245251788-a0299sb30oru85jkdo5kiuajq6278qvh.apps.googleusercontent.com";

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <AppErrorBoundary>
            <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
                <App />
            </GoogleOAuthProvider>
        </AppErrorBoundary>
    </React.StrictMode>,
)
