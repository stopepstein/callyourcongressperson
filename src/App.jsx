import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const LOOKUP_DEBOUNCE_MS = 450

const CAMPAIGN_COPY = {
  billShortName: 'MAD Act',
  billLongName: 'MAD Act',
  preamble:
    'Replace this draft preamble with your final campaign language for the MAD Act. Suggested direction: this bill should mandate full, lawful transparency around relevant records while protecting victims, preserving due process, and ensuring public accountability for failures in oversight.',
  billOutline: [
    'Require timely public release of eligible Epstein-related records through a defined federal review process.',
    'Create clear redaction rules that protect victims and legally protected personal data while preventing over-redaction.',
    'Set hard disclosure deadlines, reporting requirements, and penalties for noncompliance by agencies.',
    'Require periodic transparency reports to Congress and to the public until all eligible records are reviewed.',
  ],
}

function App() {
  const [zipInput, setZipInput] = useState('')
  const [lookupStatus, setLookupStatus] = useState('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [locationLabel, setLocationLabel] = useState('')
  const [districtLabel, setDistrictLabel] = useState('')
  const [officials, setOfficials] = useState([])
  const [activeZip, setActiveZip] = useState('')
  const [callChecks, setCallChecks] = useState({})
  const [isBillModalOpen, setIsBillModalOpen] = useState(false)
  const [callbackReminderDate, setCallbackReminderDate] = useState('')

  const requestIdRef = useRef(0)

  const runLookup = useCallback(async (zip) => {
    const requestId = requestIdRef.current + 1
    requestIdRef.current = requestId
    setLookupStatus('loading')
    setErrorMessage('')

    try {
      const lookupResult = await lookupOfficialsByZip(zip)
      if (requestId !== requestIdRef.current) {
        return
      }

      const storedChecks = loadStoredChecks(zip, lookupResult.officials)
      const storedReminder = loadStoredReminder(zip)
      const shouldAutoSetReminder =
        !storedReminder && isChecklistComplete(lookupResult.officials, storedChecks)
      const nextReminderDate = shouldAutoSetReminder ? getTomorrowIsoDate() : storedReminder

      if (shouldAutoSetReminder) {
        storeReminderDate(zip, nextReminderDate)
      }

      setLookupStatus('success')
      setLocationLabel(lookupResult.locationLabel)
      setDistrictLabel(lookupResult.districtLabel)
      setOfficials(lookupResult.officials)
      setActiveZip(zip)
      setCallChecks(storedChecks)
      setCallbackReminderDate(nextReminderDate)
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return
      }

      setLookupStatus('error')
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Unable to look up legislators right now. Please try again.',
      )
      setLocationLabel('')
      setDistrictLabel('')
      setOfficials([])
      setActiveZip('')
      setCallChecks({})
      setCallbackReminderDate('')
    }
  }, [])

  useEffect(() => {
    if (zipInput.length !== 5) {
      return
    }

    const timeoutId = window.setTimeout(() => {
      runLookup(zipInput)
    }, LOOKUP_DEBOUNCE_MS)

    return () => {
      window.clearTimeout(timeoutId)
    }
  }, [zipInput, runLookup])

  useEffect(() => {
    if (!activeZip || officials.length === 0) {
      return
    }

    try {
      window.localStorage.setItem(getProgressStorageKey(activeZip), JSON.stringify(callChecks))
    } catch {
      // Ignore storage failures in private mode or restricted environments.
    }
  }, [activeZip, callChecks, officials.length])

  useEffect(() => {
    if (!isBillModalOpen) {
      return
    }

    const previousOverflow = document.body.style.overflow
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsBillModalOpen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleEscape)

    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isBillModalOpen])

  const calledCount = useMemo(
    () => officials.filter((official) => Boolean(callChecks[official.id])).length,
    [officials, callChecks],
  )

  const progressPercent = officials.length > 0 ? (calledCount / officials.length) * 100 : 0
  const allCallsComplete = officials.length > 0 && calledCount === officials.length

  const callScript = useMemo(() => {
    const zipForScript = activeZip || '[ZIP]'

    return [
      `Hi, my name is [YOUR NAME], and I live in ZIP code ${zipForScript}.`,
      '',
      `I am calling to ask the office to support and vote YES on the ${CAMPAIGN_COPY.billLongName}.`,
      'This bill should guarantee full lawful transparency and real accountability.',
      '',
      'Please share the member\'s position and pass along my support for immediate action.',
      'Thank you.',
    ].join('\n')
  }, [activeZip])

  const handleZipChange = (event) => {
    const nextZip = normalizeZip(event.target.value)
    setZipInput(nextZip)

    if (nextZip.length !== 5) {
      requestIdRef.current += 1
      setLookupStatus('idle')
      setErrorMessage('')
      setLocationLabel('')
      setDistrictLabel('')
      setOfficials([])
      setActiveZip('')
      setCallChecks({})
      setCallbackReminderDate('')
    }
  }

  const handleManualLookup = () => {
    if (zipInput.length === 5) {
      runLookup(zipInput)
    }
  }

  const toggleCallCheck = (officialId) => {
    setCallChecks((previousChecks) => {
      const nextChecks = {
        ...previousChecks,
        [officialId]: !previousChecks[officialId],
      }

      maybeStoreReminder(activeZip, callbackReminderDate, officials, nextChecks, setCallbackReminderDate)
      return nextChecks
    })
  }

  const markCalledFromPhoneTap = (officialId) => {
    setCallChecks((previousChecks) => {
      if (previousChecks[officialId]) {
        return previousChecks
      }

      const nextChecks = {
        ...previousChecks,
        [officialId]: true,
      }

      maybeStoreReminder(activeZip, callbackReminderDate, officials, nextChecks, setCallbackReminderDate)
      return nextChecks
    })
  }

  return (
    <>
      <div className="sky-overlay" aria-hidden="true" />
      <main className="app-shell">
        <section className="hero panel">
          <p className="eyebrow">Make 3 Calls. Build Pressure.</p>
          <h1>Call Your Congressperson About the MAD Act</h1>
          <p className="hero-copy">
            Enter your ZIP code and instantly get your U.S. House member plus both U.S. senators,
            including tap-to-call phone links and a ready-to-read script.
          </p>
          <div className="hero-actions">
            <button type="button" className="btn btn-primary" onClick={() => setIsBillModalOpen(true)}>
              Read Bill + Preamble
            </button>
          </div>
        </section>

        <section className="panel lookup" id="lookup-form">
          <div className="lookup-header">
            <h2>Find Your Lawmakers</h2>
            <p>Lookup starts automatically after 5 digits.</p>
          </div>
          <div className="lookup-row">
            <label htmlFor="zip-input" className="sr-only">
              ZIP code
            </label>
            <input
              id="zip-input"
              name="zip"
              type="text"
              inputMode="numeric"
              autoComplete="postal-code"
              placeholder="ZIP code"
              value={zipInput}
              onChange={handleZipChange}
              className="zip-input"
            />
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleManualLookup}
              disabled={zipInput.length !== 5 || lookupStatus === 'loading'}
            >
              {lookupStatus === 'loading' ? 'Looking up...' : 'Find'}
            </button>
          </div>

          {lookupStatus === 'loading' ? (
            <p className="status status-loading">Looking up elected officials...</p>
          ) : null}

          {lookupStatus === 'error' ? <p className="status status-error">{errorMessage}</p> : null}

          {lookupStatus === 'success' ? (
            <p className="status status-success">
              {locationLabel} {districtLabel ? `· ${districtLabel}` : ''}
            </p>
          ) : null}
        </section>

        {officials.length > 0 ? (
          <>
            <section className="panel officials-panel">
              <h2>Tap To Call</h2>
              <div className="officials-grid">
                {officials.map((official) => {
                  const isChecked = Boolean(callChecks[official.id])

                  return (
                    <article key={official.id} className={`official-card ${isChecked ? 'official-card-done' : ''}`}>
                      <div className="official-topline">
                        <p className="office-label">{official.officeLabel}</p>
                        <button
                          type="button"
                          className={`check-toggle ${isChecked ? 'check-toggle-on' : ''}`}
                          aria-label={
                            isChecked
                              ? `Unmark ${official.name} as called`
                              : `Mark ${official.name} as called`
                          }
                          onClick={() => toggleCallCheck(official.id)}
                        >
                          {isChecked ? '✓' : '○'}
                        </button>
                      </div>
                      <h3>{official.name}</h3>
                      <p className="party-line">
                        {official.party} {official.state ? `· ${official.state}` : ''}
                      </p>

                      <div className="official-actions">
                        {official.phone ? (
                          <a
                            className="phone-link"
                            href={toTelHref(official.phone)}
                            onClick={() => markCalledFromPhoneTap(official.id)}
                          >
                            Call {formatPhone(official.phone)}
                          </a>
                        ) : (
                          <p className="phone-unavailable">Phone number unavailable</p>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
              <p className="data-note">Data source: GovTrack public API (current congressional roles).</p>
            </section>

            <section className="panel script-panel">
              <h2>Call Script</h2>
              <p>Read this while you are on the phone:</p>
              <pre className="script-block">{callScript}</pre>
            </section>

            <section className="panel progress-panel">
              <div className="progress-topline">
                <h2>Citizen Checklist</h2>
                <p>
                  {calledCount} of {officials.length} calls completed
                </p>
              </div>
              <div className="progress-track" role="presentation" aria-hidden="true">
                <span className="progress-fill" style={{ width: `${progressPercent}%` }} />
              </div>
              {allCallsComplete ? (
                <>
                  <p className="completion-badge">Duty fulfilled. All calls complete.</p>
                  {callbackReminderDate ? (
                    <p className="callback-reminder">
                      Callback reminder saved for {formatDisplayDate(callbackReminderDate)}.
                    </p>
                  ) : null}
                </>
              ) : (
                <p className="completion-hint">Finish all three calls to complete the mission.</p>
              )}
            </section>
          </>
        ) : null}
      </main>

      {isBillModalOpen ? (
        <div className="modal-backdrop" onClick={() => setIsBillModalOpen(false)}>
          <div
            className="modal-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="bill-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="modal-close" onClick={() => setIsBillModalOpen(false)}>
              Close
            </button>
            <h2 id="bill-title">{CAMPAIGN_COPY.billLongName}</h2>
            <section className="modal-section">
              <h3>Preamble (Editable Draft)</h3>
              <p>{CAMPAIGN_COPY.preamble}</p>
            </section>
            <section className="modal-section">
              <h3>Bill Framework (Editable Draft)</h3>
              <ol>
                {CAMPAIGN_COPY.billOutline.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ol>
            </section>
            <button type="button" className="btn btn-primary" onClick={() => setIsBillModalOpen(false)}>
              Close
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}

function normalizeZip(rawValue) {
  return rawValue.replace(/\D/g, '').slice(0, 5)
}

function getProgressStorageKey(zip) {
  return `call-progress-${zip}`
}

function getReminderStorageKey(zip) {
  return `call-reminder-${zip}`
}

function loadStoredChecks(zip, officials) {
  let savedChecks = {}

  try {
    const rawValue = window.localStorage.getItem(getProgressStorageKey(zip))
    if (rawValue) {
      const parsed = JSON.parse(rawValue)
      if (parsed && typeof parsed === 'object') {
        savedChecks = parsed
      }
    }
  } catch {
    savedChecks = {}
  }

  return officials.reduce((result, official) => {
    result[official.id] = Boolean(savedChecks[official.id])
    return result
  }, {})
}

function loadStoredReminder(zip) {
  try {
    return window.localStorage.getItem(getReminderStorageKey(zip)) ?? ''
  } catch {
    return ''
  }
}

function storeReminderDate(zip, reminderDate) {
  try {
    window.localStorage.setItem(getReminderStorageKey(zip), reminderDate)
  } catch {
    // Ignore storage failures in private mode or restricted environments.
  }
}

async function lookupOfficialsByZip(zip) {
  const zipData = await fetchJson(`https://api.zippopotam.us/us/${zip}`, 'ZIP code')
  const primaryPlace = zipData?.places?.[0]

  if (!primaryPlace?.latitude || !primaryPlace?.longitude) {
    throw new Error('ZIP lookup did not return enough location data.')
  }

  const locationLabel = `${primaryPlace['place name']}, ${primaryPlace['state abbreviation']}`

  const censusUrl = new URL('https://geocoding.geo.census.gov/geocoder/geographies/coordinates')
  censusUrl.search = new URLSearchParams({
    x: primaryPlace.longitude,
    y: primaryPlace.latitude,
    benchmark: 'Public_AR_Current',
    vintage: 'Current_Current',
    format: 'jsonp',
  }).toString()

  const censusData = await fetchJsonp(censusUrl.toString(), 'Congressional district')
  const geographies = censusData?.result?.geographies
  const stateCode = geographies?.States?.[0]?.STUSAB ?? primaryPlace['state abbreviation']

  if (!stateCode) {
    throw new Error('Could not determine a state for that ZIP code.')
  }

  const districtNumber = extractDistrictNumber(geographies)

  const [houseData, senateData] = await Promise.all([
    fetchJson(
      buildGovTrackUrl({
        current: 'true',
        role_type: 'representative',
        state: stateCode,
        district: String(districtNumber),
      }),
      'House representative',
    ),
    fetchJson(
      buildGovTrackUrl({
        current: 'true',
        role_type: 'senator',
        state: stateCode,
      }),
      'Senators',
    ),
  ])

  const houseRole = houseData?.objects?.[0]
  const senateRoles = Array.isArray(senateData?.objects) ? senateData.objects.slice(0, 2) : []

  const officials = [
    ...(houseRole ? [toOfficial(houseRole, 'House of Representatives', 0)] : []),
    ...senateRoles.map((role) => toOfficial(role, 'U.S. Senator', 1)),
  ]

  if (officials.length === 0) {
    throw new Error('No federal officials were found for that ZIP code.')
  }

  return {
    officials: officials.sort((left, right) => left.sortOrder - right.sortOrder),
    locationLabel,
    districtLabel: formatDistrictLabel(districtNumber),
  }
}

function toOfficial(role, officeLabel, sortOrder) {
  const nameSource = role?.person?.name ?? role?.description ?? 'Unknown official'
  const normalizedName = nameSource.replace(/\s*\[[^\]]+\]\s*$/, '').trim()

  return {
    id: `${officeLabel}-${role?.person?.id ?? role?.person?.bioguideid ?? normalizedName}`,
    officeLabel,
    sortOrder,
    name: normalizedName,
    party: role?.party ?? 'Independent',
    state: role?.state ?? '',
    phone: role?.phone ?? '',
  }
}

function buildGovTrackUrl(params) {
  const url = new URL('https://www.govtrack.us/api/v2/role')
  url.search = new URLSearchParams(params).toString()
  return url.toString()
}

function extractDistrictNumber(geographies) {
  const key = Object.keys(geographies ?? {}).find((name) => name.includes('Congressional Districts'))
  const districtEntry = key ? geographies[key]?.[0] : null

  if (!districtEntry) {
    throw new Error('Could not determine congressional district for that ZIP code.')
  }

  const districtCodeKey = Object.keys(districtEntry).find((fieldName) => /^CD\d+$/.test(fieldName))
  const rawDistrictValue = districtCodeKey ? districtEntry[districtCodeKey] : null
  const parsedDistrict = Number.parseInt(rawDistrictValue, 10)

  if (Number.isNaN(parsedDistrict)) {
    throw new Error('Unable to parse congressional district number.')
  }

  // DC and territories can report non-standard 98/99 district codes in Census geographies.
  return parsedDistrict >= 98 ? 0 : parsedDistrict
}

function formatDistrictLabel(districtNumber) {
  return districtNumber === 0
    ? 'Congressional District: At-Large'
    : `Congressional District: ${districtNumber}`
}

function toTelHref(phoneNumber) {
  const digitsOnly = String(phoneNumber).replace(/[^\d+]/g, '')
  return `tel:${digitsOnly}`
}

function formatPhone(phoneNumber) {
  const digitsOnly = String(phoneNumber).replace(/\D/g, '')

  if (digitsOnly.length === 10) {
    return `(${digitsOnly.slice(0, 3)}) ${digitsOnly.slice(3, 6)}-${digitsOnly.slice(6)}`
  }

  return phoneNumber
}

function getTomorrowIsoDate() {
  const tomorrow = new Date()
  tomorrow.setHours(0, 0, 0, 0)
  tomorrow.setDate(tomorrow.getDate() + 1)
  const year = tomorrow.getFullYear()
  const month = String(tomorrow.getMonth() + 1).padStart(2, '0')
  const day = String(tomorrow.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function formatDisplayDate(isoDate) {
  const parsed = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) {
    return 'tomorrow'
  }

  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(parsed)
}

function isChecklistComplete(officials, checks) {
  return officials.length > 0 && officials.every((official) => Boolean(checks[official.id]))
}

function maybeStoreReminder(activeZip, currentReminderDate, officials, nextChecks, setCallbackReminderDate) {
  if (!activeZip || currentReminderDate || !isChecklistComplete(officials, nextChecks)) {
    return
  }

  const tomorrowIsoDate = getTomorrowIsoDate()
  setCallbackReminderDate(tomorrowIsoDate)
  storeReminderDate(activeZip, tomorrowIsoDate)
}

async function fetchJson(url, label) {
  let response

  try {
    response = await fetch(url)
  } catch {
    throw new Error(`Network error while looking up ${label}.`)
  }

  if (!response.ok) {
    if (response.status === 404 && label === 'ZIP code') {
      throw new Error('That ZIP code was not found.')
    }

    throw new Error(`${label} lookup failed (${response.status}).`)
  }

  return response.json()
}

function fetchJsonp(url, label) {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error(`${label} lookup is not available in this environment.`))
  }

  return new Promise((resolve, reject) => {
    const callbackName = `jsonpCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`
    const script = document.createElement('script')
    const timeoutId = window.setTimeout(() => {
      cleanup()
      reject(new Error(`${label} lookup timed out. Please try again.`))
    }, 12000)

    const cleanup = () => {
      window.clearTimeout(timeoutId)
      delete window[callbackName]
      script.remove()
    }

    window[callbackName] = (data) => {
      cleanup()
      resolve(data)
    }

    script.onerror = () => {
      cleanup()
      reject(new Error(`Network error while looking up ${label}.`))
    }

    const urlObject = new URL(url)
    urlObject.searchParams.set('callback', callbackName)
    script.src = urlObject.toString()
    script.async = true
    document.body.appendChild(script)
  })
}

export default App
