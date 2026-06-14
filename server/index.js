import cors from 'cors'
import dotenv from 'dotenv'
import express from 'express'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
dotenv.config({ path: join(dirname(__dirname), '.env.local') })
dotenv.config()

const PORT = Number(process.env.PORT || 8787)
const ADZUNA_APP_ID = process.env.ADZUNA_APP_ID || process.env.VITE_ADZUNA_APP_ID || ''
const ADZUNA_APP_KEY = process.env.ADZUNA_APP_KEY || process.env.VITE_ADZUNA_APP_KEY || ''

// Optional: enables AI parsing of pasted resume / job-description text into
// structured tracker fields. Absent key degrades gracefully (parse endpoint 503s).
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || ''
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-opus-4-8'

const app = express()
app.use(cors())
app.use(express.json())

function shouldPreferTechCategory(query) {
  const normalized = query.toLowerCase()
  const techSignals = [
    'software',
    'developer',
    'engineer',
    'data',
    'analyst',
    'cyber',
    'security',
    'ai',
    'machine learning',
    'frontend',
    'backend',
    'full stack',
    'devops',
    'cloud',
    'product',
    'ux',
    'designer',
    'qa',
    'automation',
    'it ',
    'tech',
  ]

  return techSignals.some((signal) => normalized.includes(signal))
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function splitQueryTokens(query) {
  return query
    .toLowerCase()
    .split(/[\s,/-]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3)
}

function matchesQuery(job, query) {
  const normalizedQuery = query.trim().toLowerCase()
  if (!normalizedQuery) return true

  const haystack = `${job.title} ${job.company} ${job.description} ${job.location}`.toLowerCase()
  if (haystack.includes(normalizedQuery)) return true

  const tokens = splitQueryTokens(query)
  if (!tokens.length) return true

  const tokenMatches = tokens.filter((token) => {
    const pattern = new RegExp(`\\b${escapeRegExp(token)}`, 'i')
    return pattern.test(haystack)
  })

  return tokenMatches.length >= Math.max(1, Math.ceil(tokens.length * 0.6))
}

function formatSalary(min, max) {
  if (!min && !max) return 'Salary not listed'

  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  })

  if (min && max) return `${formatter.format(min)} - ${formatter.format(max)}`
  return formatter.format(min ?? max ?? 0)
}

async function fetchLiveJobs(query, location) {
  if (!ADZUNA_APP_ID || !ADZUNA_APP_KEY) {
    throw new Error('Adzuna credentials are missing on the server.')
  }

  const prefersTechCategory = shouldPreferTechCategory(query)
  const attempts = prefersTechCategory
    ? [
        { query, location, category: 'it-jobs', label: `Showing current tech roles near ${location}.` },
        { query, location, category: '', label: `Showing broader current roles near ${location}.` },
        { query, location: '', category: 'it-jobs', label: 'Showing current tech roles across the U.S.' },
        { query, location: '', category: '', label: 'Showing broader current roles across the U.S.' },
      ]
    : [
        { query, location, category: '', label: `Showing current roles near ${location}.` },
        { query, location: '', category: '', label: 'Showing current roles across the U.S.' },
      ]

  for (const attempt of attempts) {
    const url =
      `https://api.adzuna.com/v1/api/jobs/us/search/1?app_id=${ADZUNA_APP_ID}` +
      `&app_key=${ADZUNA_APP_KEY}` +
      `&results_per_page=10` +
      `&what=${encodeURIComponent(attempt.query)}` +
      `&sort_by=date` +
      (attempt.location ? `&where=${encodeURIComponent(attempt.location)}` : '') +
      (attempt.category ? `&category=${encodeURIComponent(attempt.category)}` : '')

    const response = await fetch(url)
    if (!response.ok) continue

    const data = await response.json()
    const jobs =
      data.results?.map((job) => ({
        id: String(job.id),
        title: job.title,
        company: job.company?.display_name || 'Unknown company',
        location: job.location?.display_name || attempt.location || 'Location not listed',
        link: job.redirect_url,
        created: job.created,
        salary: formatSalary(job.salary_min, job.salary_max),
        description: job.description,
      }))
        .filter((job) => matchesQuery(job, query)) ?? []

    if (jobs.length) {
      return { jobs, notice: attempt.label }
    }
  }

  return {
    jobs: [],
    notice: '',
  }
}

// Calls the Anthropic Messages API with a JSON-schema structured output so the
// reply is a single, parseable application record. Raw fetch (no SDK) keeps the
// server dependency-free and consistent with the Adzuna proxy above.
async function parseApplicationText(text) {
  if (!ANTHROPIC_API_KEY) {
    const error = new Error('AI parsing is not configured on the server.')
    error.statusCode = 503
    throw error
  }

  const schema = {
    type: 'object',
    properties: {
      company: { type: 'string', description: 'Hiring company name, or empty string if unknown.' },
      role: { type: 'string', description: 'Job title / role, or empty string if unknown.' },
      location: { type: 'string', description: 'Location (city, state, or Remote), or empty string.' },
      link: { type: 'string', description: 'Application or listing URL if present, else empty string.' },
      notes: { type: 'string', description: 'A one or two sentence summary of key requirements or details.' },
    },
    required: ['company', 'role', 'location', 'link', 'notes'],
    additionalProperties: false,
  }

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: ANTHROPIC_MODEL,
      max_tokens: 1024,
      system:
        'You extract structured job-application fields from a pasted resume snippet or job description. ' +
        'Return only the fields requested. If a field is not present in the text, return an empty string for it. ' +
        'Do not invent companies, roles, or links.',
      output_config: {
        format: { type: 'json_schema', schema },
      },
      messages: [{ role: 'user', content: text }],
    }),
  })

  if (!response.ok) {
    const detail = await response.text().catch(() => '')
    const error = new Error(
      response.status === 401
        ? 'AI parsing rejected the configured API key.'
        : 'AI parsing service is unavailable right now.',
    )
    error.statusCode = response.status === 401 ? 502 : 502
    error.detail = detail
    throw error
  }

  const data = await response.json()
  // output_config.format guarantees the first text block is valid JSON for the schema.
  const block = Array.isArray(data.content)
    ? data.content.find((b) => b.type === 'text')
    : null
  if (!block?.text) {
    const error = new Error('AI parsing returned an empty result.')
    error.statusCode = 502
    throw error
  }

  return JSON.parse(block.text)
}

// Health checks keep local development simple and give deploy targets
// a low-cost endpoint to verify the API is online. `aiParsing` lets the client
// hide the AI-parse affordance when no key is configured.
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, aiParsing: Boolean(ANTHROPIC_API_KEY) })
})

// AI-assisted intake: paste a resume snippet or job description and get back
// structured tracker fields. Gated on ANTHROPIC_API_KEY; degrades to 503.
app.post('/api/parse/application', async (req, res) => {
  const text = String(req.body?.text || '').trim()

  if (!text) {
    res.status(400).json({ error: 'Some text to parse is required.' })
    return
  }
  if (text.length > 12000) {
    res.status(413).json({ error: 'That text is too long to parse. Trim it down and try again.' })
    return
  }

  try {
    const fields = await parseApplicationText(text)
    res.json({ fields })
  } catch (error) {
    const status = error.statusCode || 500
    res.status(status).json({
      error: error instanceof Error ? error.message : 'Unable to parse that text right now.',
    })
  }
})

// The web app talks to Supabase directly for auth + tracker storage.
// This server is intentionally scoped to live job discovery only.
app.get('/api/jobs/search', async (req, res) => {
  const query = String(req.query.q || '').trim()
  const location = String(req.query.location || '').trim()

  if (!query) {
    res.status(400).json({ error: 'A search query is required.' })
    return
  }

  try {
    const result = await fetchLiveJobs(query, location)
    res.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to load live jobs right now.'
    res.status(500).json({ error: message })
  }
})

app.listen(PORT, () => {
  console.log(`ApplyTrack API listening on http://localhost:${PORT}`)
})
