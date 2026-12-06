import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/glass-kit.css';
import './styles/app.css';
import './styles/dsh.css';
import './styles/glass.css';
import './styles/liquid.css';
import App from './App.jsx';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
