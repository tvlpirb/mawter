import { useEffect, useState } from 'react'

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') {
    return false
  }
  return (
    window.matchMedia?.('(display-mode: standalone)').matches === true ||
    (navigator as { standalone?: boolean }).standalone === true
  )
}

export function isIos(): boolean {
  if (typeof navigator === 'undefined') {
    return false
  }
  const ua = navigator.userAgent
  // iPadOS reports a Mac user agent; touch points give it away.
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1)
  )
}

export type PwaInstall = {
  /** True when the installed app is already running standalone. */
  installed: boolean
  /** True when the browser offered an install prompt we can trigger. */
  canInstall: boolean
  /** Whether the device is iOS, which uses the Share menu instead. */
  ios: boolean
  /** Show the browser install prompt; resolves to whether it was accepted. */
  install: () => Promise<boolean>
}

/** Track PWA installability and offer the browser's install prompt. */
export function usePwaInstall(): PwaInstall {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(
    null,
  )
  const [installed, setInstalled] = useState(isStandalone)

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setPromptEvent(event as BeforeInstallPromptEvent)
    }
    const onInstalled = () => {
      setInstalled(true)
      setPromptEvent(null)
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)

    const media = window.matchMedia?.('(display-mode: standalone)')
    const onDisplayMode = () => setInstalled(isStandalone())
    media?.addEventListener?.('change', onDisplayMode)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
      media?.removeEventListener?.('change', onDisplayMode)
    }
  }, [])

  const install = async (): Promise<boolean> => {
    if (!promptEvent) {
      return false
    }
    await promptEvent.prompt()
    const choice = await promptEvent.userChoice
    setPromptEvent(null)
    return choice.outcome === 'accepted'
  }

  return {
    installed,
    canInstall: promptEvent !== null,
    ios: isIos(),
    install,
  }
}
