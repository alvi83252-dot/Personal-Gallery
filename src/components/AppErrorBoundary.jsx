import { Component } from 'react'

/* Last-resort fallback: a broken optional asset or an unexpected error shows a
 * calm recovery screen instead of a blank page. Saved work is untouched. */
export default class AppErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('Virtual Mall Studio hit an unexpected error.', error, info)
  }

  render() {
    if (!this.state.error) return this.props.children
    return <div className="app-crash" role="alert">
      <span className="eyebrow">SOMETHING WENT SIDEWAYS</span>
      <h1>The studio could not finish opening.</h1>
      <p>Your projects and shelf images are still saved in this browser. Reloading usually fixes it.</p>
      <div className="app-crash-actions">
        <button type="button" className="button button-primary" onClick={() => window.location.reload()}>Reload the studio</button>
        <button type="button" className="button button-secondary" onClick={() => this.setState({ error: null })}>Try again</button>
      </div>
    </div>
  }
}
