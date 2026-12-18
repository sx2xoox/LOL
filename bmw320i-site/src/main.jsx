import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import gsap from 'gsap'
import './index.css'

// 프레임이 크게 밀려도 전환이 느려지지 않게 (기본값은 긴 프레임을 33ms 로 깎아 슬로모션이 됨)
gsap.ticker.lagSmoothing(0)

if (import.meta.env.DEV) import("./lib/store").then((m) => (window.__store = m.useStore))
ReactDOM.createRoot(document.getElementById('root')).render(<App />)
