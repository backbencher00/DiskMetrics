import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from './app/context/AuthContext';
import App from './app/App';
import './styles/index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* ✅ AuthProvider wraps everything — token is available to App and all children */}
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>
);
