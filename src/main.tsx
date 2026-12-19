import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { ConfigErrorScreen } from '@/app/ConfigErrorScreen';
import { router } from '@/app/router';
import { envError } from '@/lib/env';
import './app/fonts';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('No se encontró #root');

createRoot(root).render(
  <StrictMode>{envError ? <ConfigErrorScreen message={envError} /> : <RouterProvider router={router} />}</StrictMode>,
);
