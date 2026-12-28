import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './components/AuthContext.tsx';
import { CategoriesProvider } from './components/CategoriesContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AuthProvider>
      <CategoriesProvider>
        <App />
      </CategoriesProvider>
    </AuthProvider>
  </ErrorBoundary>
);
