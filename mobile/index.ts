import './boot'
import { uiLang, isFa } from './locale.ts'
import { registerRootComponent } from 'expo'
import { AppRegistry } from 'react-native'
import './background'
import App from './App'
import { AssistPanel } from './AssistPanel'
import { assistReady } from './assist'
if (typeof document !== 'undefined') {
  document.documentElement.lang = uiLang
  document.title = isFa ? 'تیمیفی' : 'Timifi'
  // RN Web already mirrors explicit rows. Only text inherits the writing direction.
  document.documentElement.dir = 'ltr'
  // Mobile browsers can leave the layout viewport behind the on-screen keyboard.
  const root = document.getElementById('root')
  const viewport = window.visualViewport
  if (root && viewport) {
    const fit = () => {
      if (viewport.scale !== 1) return
      root.style.height = Math.round(viewport.height) + 'px'
      root.style.top = Math.round(viewport.offsetTop) + 'px'
    }
    root.style.position = 'absolute'
    root.style.width = '100%'
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    fit()
  }
}
registerRootComponent(App)
if (assistReady) AppRegistry.registerComponent('assist', () => AssistPanel)
