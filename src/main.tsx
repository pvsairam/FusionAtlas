import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { LiamApp } from './variants/liam/LiamApp'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LiamApp />
  </StrictMode>,
)
