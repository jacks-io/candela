const API_KEY = import.meta.env.VITE_GOOGLE_PLACES_API_KEY ?? ""

let loadPromise: Promise<boolean> | null = null

function loadScript(): Promise<boolean> {
    if (loadPromise) return loadPromise
    loadPromise = new Promise((resolve) => {
        if (typeof google !== "undefined" && google.maps?.places) {
            resolve(true)
            return
        }
        const script = document.createElement("script")
        script.src = `https://maps.googleapis.com/maps/api/js?key=${API_KEY}&libraries=places&v=weekly`
        script.async = true
        script.onload = () => resolve(true)
        script.onerror = () => {
            console.error("Google Maps script failed to load")
            resolve(false)
        }
        document.head.appendChild(script)
    })
    return loadPromise
}

export async function ensurePlaces(): Promise<boolean> {
    if (!API_KEY) return false
    return loadScript()
}

export interface ParsedAddress {
    street: string
    city: string
    state: string
    zip: string
}

export function parseAddressComponents(
    components: google.maps.places.AddressComponent[],
    formattedAddress?: string,
): ParsedAddress {
    let streetNumber = ""
    let route = ""
    let city = ""
    let state = ""
    let zip = ""

    for (const c of components) {
        const type = c.types[0]
        if (type === "street_number") streetNumber = c.longText ?? ""
        else if (type === "route") route = c.longText ?? ""
        else if (type === "locality") city = c.longText ?? ""
        else if (type === "administrative_area_level_1")
            state = c.shortText ?? ""
        else if (type === "postal_code") zip = c.longText ?? ""
    }

    let street = [streetNumber, route].filter(Boolean).join(" ")
    if (!street && formattedAddress) {
        street = formattedAddress.split(",")[0]?.trim() ?? ""
    }

    return { street, city, state, zip }
}
