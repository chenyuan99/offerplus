import React from 'react'
import { createRoot } from 'react-dom/client'
import { JobReview } from '../../src/JobReview'
import '../popup/style.css'
import './style.css'

createRoot(document.getElementById('root')!).render(<JobReview panel />)
