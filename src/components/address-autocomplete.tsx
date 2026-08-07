import { MapPin } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import {
    ensurePlaces,
    type ParsedAddress,
    parseAddressComponents,
} from "@/lib/google-places"

interface Suggestion {
    placeId: string
    mainText: string
    secondaryText: string
}

interface AddressAutocompleteProps {
    /** Binds a `<label htmlFor>` to the underlying text input. */
    id?: string
    value: string
    onChange: (value: string) => void
    onSelect: (parsed: ParsedAddress) => void
    onBlur?: () => void
    className?: string
    placeholder?: string
}

export function AddressAutocomplete({
    id,
    value,
    onChange,
    onSelect,
    onBlur,
    className = "",
    placeholder = "Start typing an address…",
}: AddressAutocompleteProps) {
    const [suggestions, setSuggestions] = useState<Suggestion[]>([])
    const [open, setOpen] = useState(false)
    const [activeIndex, setActiveIndex] = useState(-1)
    const [enabled, setEnabled] = useState(false)

    const sessionRef =
        useRef<google.maps.places.AutocompleteSessionToken | null>(null)
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    const listRef = useRef<HTMLUListElement>(null)

    // Initialize once
    useEffect(() => {
        let cancelled = false
        ensurePlaces().then((ok) => {
            if (cancelled || !ok) return
            sessionRef.current =
                new google.maps.places.AutocompleteSessionToken()
            setEnabled(true)
        })
        return () => {
            cancelled = true
        }
    }, [])

    const fetchSuggestions = useCallback(
        async (input: string) => {
            if (!enabled || input.length < 3) {
                setSuggestions([])
                setOpen(false)
                return
            }

            try {
                const request: google.maps.places.AutocompleteRequest = {
                    input,
                    sessionToken: sessionRef.current!,
                    includedRegionCodes: ["us"],
                    includedPrimaryTypes: [
                        "street_address",
                        "subpremise",
                        "premise",
                    ],
                }

                const { suggestions: results } =
                    await google.maps.places.AutocompleteSuggestion.fetchAutocompleteSuggestions(
                        request,
                    )

                const mapped: Suggestion[] = []
                for (const s of results) {
                    const p = s.placePrediction
                    if (!p) continue
                    mapped.push({
                        placeId: p.placeId,
                        mainText: p.mainText?.text ?? "",
                        secondaryText: p.secondaryText?.text ?? "",
                    })
                }
                setSuggestions(mapped)
                setActiveIndex(-1)
                setOpen(mapped.length > 0)
            } catch (err) {
                console.error("Autocomplete fetch error:", err)
                setSuggestions([])
                setOpen(false)
            }
        },
        [enabled],
    )

    const handleChange = (text: string) => {
        onChange(text)
        if (debounceRef.current) clearTimeout(debounceRef.current)
        debounceRef.current = setTimeout(() => fetchSuggestions(text), 300)
    }

    const selectPlace = useCallback(
        async (placeId: string) => {
            setOpen(false)
            setSuggestions([])

            try {
                const place = new google.maps.places.Place({ id: placeId })
                await place.fetchFields({
                    fields: ["addressComponents", "formattedAddress"],
                })

                if (!place.addressComponents) return

                const parsed = parseAddressComponents(
                    place.addressComponents,
                    place.formattedAddress ?? undefined,
                )
                onChange(parsed.street)
                onSelect(parsed)

                // Refresh session token for next search
                sessionRef.current =
                    new google.maps.places.AutocompleteSessionToken()
            } catch (err) {
                console.error("Place details error:", err)
            }
        },
        [onChange, onSelect],
    )

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (!open || suggestions.length === 0) return

        if (e.key === "ArrowDown") {
            e.preventDefault()
            setActiveIndex((i) => {
                const next = i < suggestions.length - 1 ? i + 1 : 0
                listRef.current?.children[next]?.scrollIntoView({
                    block: "nearest",
                })
                return next
            })
        } else if (e.key === "ArrowUp") {
            e.preventDefault()
            setActiveIndex((i) => {
                const next = i > 0 ? i - 1 : suggestions.length - 1
                listRef.current?.children[next]?.scrollIntoView({
                    block: "nearest",
                })
                return next
            })
        } else if (e.key === "Enter") {
            e.preventDefault()
            if (activeIndex >= 0 && activeIndex < suggestions.length) {
                selectPlace(suggestions[activeIndex].placeId)
            }
        } else if (e.key === "Escape") {
            setOpen(false)
        }
    }

    // Close on outside click
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (
                containerRef.current &&
                !containerRef.current.contains(e.target as Node)
            ) {
                setOpen(false)
            }
        }
        document.addEventListener("mousedown", handler)
        return () => document.removeEventListener("mousedown", handler)
    }, [])

    // Cleanup debounce
    useEffect(() => {
        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current)
        }
    }, [])

    return (
        <div ref={containerRef} className="relative">
            <input
                id={id}
                type="text"
                value={value}
                onChange={(e) => handleChange(e.target.value)}
                onKeyDown={handleKeyDown}
                onBlur={onBlur}
                onFocus={() => {
                    if (suggestions.length > 0) setOpen(true)
                }}
                placeholder={enabled ? placeholder : "Enter address"}
                className={className}
                autoComplete="off"
            />
            {open && suggestions.length > 0 && (
                <ul
                    ref={listRef}
                    className="absolute left-0 right-0 top-full z-50 mt-1 max-h-60 overflow-auto rounded-lg border border-border bg-popover shadow-lg"
                >
                    {suggestions.map((s, i) => (
                        <li
                            key={s.placeId}
                            role="option"
                            aria-selected={i === activeIndex}
                            className={`flex cursor-pointer items-center gap-2.5 px-3 py-2.5 text-sm transition-colors ${
                                i === activeIndex
                                    ? "bg-accent text-accent-foreground"
                                    : "text-popover-foreground hover:bg-accent/50"
                            }`}
                            onMouseDown={(e) => {
                                e.preventDefault()
                                selectPlace(s.placeId)
                            }}
                            onMouseEnter={() => setActiveIndex(i)}
                        >
                            <MapPin
                                size={14}
                                className="shrink-0 text-muted-foreground"
                            />
                            <span>
                                <span className="font-medium">
                                    {s.mainText}
                                </span>
                                <span className="ml-1 text-muted-foreground">
                                    {s.secondaryText}
                                </span>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
