import { useEffect, useState } from "react"

/**
 * Detects the virtual keyboard on tablets/phones using the Visual Viewport API.
 * Returns the keyboard height in pixels so layouts can compensate.
 */
export function useVirtualKeyboard() {
    const [keyboardHeight, setKeyboardHeight] = useState(0)

    useEffect(() => {
        const vv = window.visualViewport
        if (!vv) return

        // Threshold to ignore minor viewport shifts (toolbar show/hide, etc.)
        const THRESHOLD = 100

        const update = () => {
            // The keyboard eats into the visual viewport from the bottom
            const diff = window.innerHeight - vv.height
            setKeyboardHeight(diff > THRESHOLD ? diff : 0)
        }

        vv.addEventListener("resize", update)
        vv.addEventListener("scroll", update)
        return () => {
            vv.removeEventListener("resize", update)
            vv.removeEventListener("scroll", update)
        }
    }, [])

    return { keyboardHeight, isKeyboardOpen: keyboardHeight > 0 }
}
