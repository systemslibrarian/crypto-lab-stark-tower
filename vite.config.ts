import { defineConfig } from 'vite';
import pyodideAssets from 'crypto-lab-hidden-bit/vite-pyodide';
import pythonKit from 'crypto-lab-hidden-bit/vite-python-kit';

export default defineConfig({
  worker: { format: 'es' as const },
  plugins: [
    pyodideAssets(),
    pythonKit({ directory: 'python', fileName: 'stark-tower-python-kit.zip', prefix: 'stark-tower-python-kit' }),
  ],
  base: '/crypto-lab-stark-tower/',
  build: { target: 'es2022' },
});
