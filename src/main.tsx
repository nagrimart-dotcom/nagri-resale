import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './components/AuthContext.tsx';
import { CategoriesProvider } from './components/CategoriesContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { HomepageProvider } from './components/HomepageContext.tsx';
import { ProductsProvider } from './components/ProductsContext.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <AuthProvider>
      <CategoriesProvider>
        <ProductsProvider>
          <HomepageProvider>
            <App />
          </HomepageProvider>
        </ProductsProvider>
      </CategoriesProvider>
    </AuthProvider>
  </ErrorBoundary>
);
