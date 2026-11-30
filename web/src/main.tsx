import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App';
import { CustomizationProvider } from './contexts/CustomizationContext';
import './styles.css';
import './styles/storefront-ui.css';

const root = document.getElementById('root');
if (!root) throw new Error('root element missing');
createRoot(root).render(
  <StrictMode>
    <CustomizationProvider>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </CustomizationProvider>
  </StrictMode>,
);
