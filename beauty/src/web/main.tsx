import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { I18nProvider } from './i18n';
import { ToastProvider } from './lib';

createRoot(document.getElementById('root')!).render(
  <StrictMode><I18nProvider><ToastProvider><App /></ToastProvider></I18nProvider></StrictMode>,
);
