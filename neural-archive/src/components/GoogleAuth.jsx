
import { useState, useEffect } from 'react';
import { initGoogleClient, signIn, signOut } from '../services/googleApi';

const GoogleAuth = ({ onLoginSuccess, onLogout }) => {
    const [isSignedIn, setIsSignedIn] = useState(false);
    const [isInitialized, setIsInitialized] = useState(false);

    // We expect the client ID to be available in env
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

    useEffect(() => {
        if (clientId) {
            initGoogleClient(clientId, (success) => {
                setIsInitialized(success);
                // We can't easily auto-detect "signed in" state with just token model without prompt
                // But for now we rely on explicit sign in or local state if we persisted it.
                // Actually, new GIS doesn't persist auth state in the same way. 
                // We'll require a fresh sign-in on reload or handle it via a hook if we want to be fancy.
                // For MVP: Button to sign in.
            });
        }
    }, [clientId]);

    const handleSignIn = async () => {
        try {
            await signIn();
            setIsSignedIn(true);
            if (onLoginSuccess) onLoginSuccess();
        } catch (error) {
            console.error("Login failed", error);
        }
    };

    const handleSignOut = () => {
        signOut();
        setIsSignedIn(false);
        if (onLogout) onLogout();
    };

    if (!clientId) {
        return <div style={{ color: 'red', fontSize: '0.8rem' }}>Missing VITE_GOOGLE_CLIENT_ID</div>;
    }

    if (!isInitialized) {
        return <div className="review-btn" style={{ opacity: 0.5 }}>Loading key...</div>;
    }

    if (isSignedIn) {
        return (
            <button className="review-btn" onClick={handleSignOut} style={{ borderColor: '#00ff88', color: '#00ff88' }}>
                Sign Out
            </button>
        );
    }

    return (
        <button className="primary-btn" onClick={handleSignIn} style={{ background: '#fff', color: '#333' }}>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <img src="https://fonts.gstatic.com/s/i/productlogos/googleg_48dp/v6/24px.svg" alt="" width="18" />
                Sign In
            </span>
        </button>
    );
};

export default GoogleAuth;
