import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// import { ThemeProvider } from '@catalyst/design-system';
// import '@catalyst/design-system/styles/globals.css';
import { logger } from './utils/logger';
import './styles/globals.css';

// Get the root element
const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

// Create React root and render app
const root = ReactDOM.createRoot(rootElement);

try {
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );

  // Hide loading spinner once React app is rendered
  const loadingElement = document.getElementById('app-loading');
  if (loadingElement) {
    loadingElement.style.display = 'none';
  }
} catch (error) {
  logger.error('Failed to render React app:', error);

  // Show error in loading area
  const loadingElement = document.getElementById('app-loading');
  if (loadingElement) {
    loadingElement.innerHTML = `
      <div style="text-align: center; padding: 40px; color: #dc3545;">
        <h2>Failed to load application</h2>
        <p>${error instanceof Error ? error.message : 'Unknown error occurred'}</p>
        <button onclick="location.reload()" style="padding: 8px 16px; margin-top: 16px;">
          Reload Application
        </button>
      </div>
    `;
  }
}
