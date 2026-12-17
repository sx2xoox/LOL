import { Component } from 'react'

// GLB 가 깨졌거나 로드에 실패해도 사이트가 죽지 않도록 Fallback 으로 대체
export class ErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.warn('[DW] 3D 에셋 로드 실패 → Fallback 사용:', error?.message)
  }

  render() {
    return this.state.error ? this.props.fallback : this.props.children
  }
}
