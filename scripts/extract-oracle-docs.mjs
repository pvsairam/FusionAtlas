#!/usr/bin/env node
/**
 * FusionAtlas — Oracle Fusion Cloud 26D Official Documentation Extractor
 *
 * Extracts genuine tables, views, columns, primary keys, official foreign keys,
 * indexes, view SQL queries, and official documentation URLs directly from
 * Oracle Help Center (docs.oracle.com), then runs a 4-tier relationship engine:
 *   1. official  — Documented Foreign Keys verbatim from Oracle 26D docs
 *   2. view      — OFJDBC-style View-SQL join mining from Oracle's published View Queries
 *   3. bridge    — Curated polymorphic/architectural bridges (scripts/bridges.json)
 *   4. inferred  — Strict same-module PK column matching (OFJDBC NAM_ rules)
 *
 * Usage:
 *   node scripts/extract-oracle-docs.mjs --mode=poc
 *   node scripts/extract-oracle-docs.mjs --pillars=financials,procurement
 *   node scripts/extract-oracle-docs.mjs --mode=all
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as cheerio from 'cheerio'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const CACHE_DIR = path.join(ROOT, '.cache', 'oracle-26d')
const OUT_DIR = path.join(ROOT, 'public', 'data')
const MODULES_DIR = path.join(OUT_DIR, 'modules')

const BOOKS = [
  {
    id: 'financials',
    pillar: 'Financials',
    bookCode: 'oedmf',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/financials/26d/oedmf',
  },
  {
    id: 'procurement',
    pillar: 'Procurement',
    bookCode: 'oedmp',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/procurement/26d/oedmp',
  },
  {
    id: 'hcm',
    pillar: 'HCM',
    bookCode: 'oedmh',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/human-resources/oedmh',
  },
  {
    id: 'scm',
    pillar: 'SCM',
    bookCode: 'oedsc',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/supply-chain-and-manufacturing/26d/oedsc',
  },
  {
    id: 'projects',
    pillar: 'Projects',
    bookCode: 'oedpp',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/project-management/26d/oedpp',
  },
  {
    id: 'common',
    pillar: 'Applications Common',
    bookCode: 'oedma',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/applications-common/26d/oedma',
  },
  {
    id: 'cx',
    pillar: 'CX Sales & Service',
    bookCode: 'oedms',
    baseUrl: 'https://docs.oracle.com/en/cloud/saas/sales/oedms',
  },
]

// High-value cross-pillar seed set for fast POC mode (~150+ real Oracle 26D tables + views).
// Extractor also auto-expands all 1-hop official FK targets of these seeds so diagrams have zero broken links.
const POC_SEEDS = new Set([
  // Payables (AP)
  'AP_INVOICES_ALL',
  'AP_INVOICE_LINES_ALL',
  'AP_INVOICE_DISTRIBUTIONS_ALL',
  'AP_PAYMENT_SCHEDULES_ALL',
  'AP_INVOICE_PAYMENTS_ALL',
  'AP_CHECKS_ALL',
  'AP_BATCHES_ALL',
  'AP_TERMS_TL',
  'AP_TERMS_LINES',
  'AP_HOLDS_ALL',
  'AP_AWT_GROUPS',
  'AP_DISTRIBUTION_SETS_ALL',
  'AP_DOC_SEQUENCE_AUDIT',
  'AP_PAYMENT_HIST_DISTS',
  'AP_PAYMENT_HISTORY_ALL',
  'AP_PREPAY_APP_DISTS',
  'AP_SYSTEM_PARAMETERS_ALL',
  'AP_SUPPLIER_BALANCE_ITF',
  'AP_INVOICES_V',
  'AP_INVOICE_LINES_V',
  'AP_INVOICE_DISTRIBUTIONS_V',
  'AP_CHECKS_V',
  'AP_HOLDS_V',
  // Subledger Accounting (XLA)
  'XLA_AE_LINES',
  'XLA_AE_HEADERS',
  'XLA_EVENTS',
  'XLA_TRANSACTION_ENTITIES',
  'XLA_DISTRIBUTION_LINKS',
  'XLA_LEDGER_OPTIONS',
  'XLA_SUBLEDGERS',
  'XLA_ENTITY_TYPES_B',
  'XLA_EVENT_CLASSES_B',
  'XLA_EVENT_TYPES_B',
  'XLA_PRODUCT_RULES_B',
  'XLA_ACCOUNTING_ERRORS',
  'XLA_TRIAL_BALANCES',
  'XLA_CONTROL_BALANCES',
  'XLA_AC_BALANCES',
  'XLA_AE_HEADERS_GT',
  'XLA_AE_LINES_V',
  'XLA_AE_HEADERS_V',
  'XLA_EVENTS_V',
  // General Ledger (GL)
  'GL_JE_BATCHES',
  'GL_JE_HEADERS',
  'GL_JE_LINES',
  'GL_IMPORT_REFERENCES',
  'GL_CODE_COMBINATIONS',
  'GL_LEDGERS',
  'GL_BALANCES',
  'GL_PERIODS',
  'GL_PERIOD_STATUSES',
  'GL_DAILY_RATES',
  'GL_DAILY_CONVERSION_TYPES',
  'GL_ENCUMBRANCE_TYPES_B',
  'GL_JE_SOURCES_TL',
  'GL_JE_CATEGORIES_TL',
  'GL_LEDGER_CONFIGURATIONS',
  'GL_LEDGER_RELATIONSHIPS',
  'GL_USSGL_TRANSACTION_CODES',
  'GL_JE_HEADERS_V',
  'GL_JE_LINES_V',
  // Receivables (AR)
  'RA_CUSTOMER_TRX_ALL',
  'RA_CUSTOMER_TRX_LINES_ALL',
  'RA_CUST_TRX_LINE_GL_DIST_ALL',
  'RA_BATCH_SOURCES_ALL',
  'RA_CUST_TRX_TYPES_ALL',
  'AR_PAYMENT_SCHEDULES_ALL',
  'AR_CASH_RECEIPTS_ALL',
  'AR_RECEIVABLE_APPLICATIONS_ALL',
  'AR_ADJUSTMENTS_ALL',
  'AR_AGING_BUCKETS',
  'AR_AGING_BUCKET_LINES_B',
  'AR_AGING_BUCKET_LINES_TL',
  'AR_AGING_BUCKET_LINES_VL',
  // Tax & Payments & Cash Management & Intercompany
  'ZX_LINES',
  'ZX_LINES_SUMMARY',
  'ZX_REC_NREC_DIST',
  'ZX_RATES_B',
  'ZX_TAXES_B',
  'IBY_DOCS_PAYABLE_ALL',
  'IBY_PAYMENTS_ALL',
  'IBY_PAY_INSTRUCTIONS_ALL',
  'IBY_EXT_BANK_ACCOUNTS',
  'IBY_PAYMENT_METHODS_B',
  'CE_BANK_ACCOUNTS',
  'CE_BANK_ACCT_USES_ALL',
  'CE_STATEMENT_HEADERS',
  'CE_STATEMENT_LINES',
  'FUN_TRX_HEADERS',
  'FUN_TRX_LINES',
  'XLE_ENTITY_PROFILES',
  // Procurement (PO & POZ)
  'PO_HEADERS_ALL',
  'PO_LINES_ALL',
  'PO_LINE_LOCATIONS_ALL',
  'PO_DISTRIBUTIONS_ALL',
  'PO_VERSIONS',
  'PO_AGENT_ACCESSES',
  'POR_REQUISITION_HEADERS_ALL',
  'POR_REQUISITION_LINES_ALL',
  'POR_REQ_DISTRIBUTIONS_ALL',
  'POZ_SUPPLIERS',
  'POZ_SUPPLIERS_V',
  'POZ_SUPPLIER_SITES_ALL_M',
  'POZ_SUPPLIER_SITES_V',
  'POZ_SUPPLIER_CONTACTS',
  'POZ_SUPPLIER_ADDRESS_V',
  // Applications Common (HZ / FND)
  'HZ_PARTIES',
  'HZ_PARTY_SITES',
  'HZ_LOCATIONS',
  'HZ_CUST_ACCOUNTS',
  'HZ_CUST_ACCT_SITES_ALL',
  'HZ_CUST_SITE_USES_ALL',
  'HZ_CONTACT_POINTS',
  'FND_CURRENCIES',
  'FND_LOOKUP_VALUES_B',
  'FND_LOOKUP_VALUES_TL',
  'FND_TERRITORIES_B',
  'FND_SETID_SETS',
  // HCM (PER / PAY)
  'PER_ALL_PEOPLE_F',
  'PER_PERSON_NAMES_F',
  'PER_ALL_ASSIGNMENTS_M',
  'PER_PERIODS_OF_SERVICE',
  'PER_EMAIL_ADDRESSES',
  'PER_JOBS_F',
  'PER_GRADES_F',
  'PER_DEPARTMENTS',
  'HR_ALL_ORGANIZATION_UNITS_F',
  'HR_ORGANIZATION_UNITS_F_TL',
  'HR_LOCATIONS_ALL_F',
  'PAY_PAYROLL_ACTIONS',
  'PAY_PAYROLL_REL_ACTIONS',
  'PAY_RUN_RESULTS',
  'PAY_ELEMENT_TYPES_F',
  // SCM (EGP / INV / DOO / WSH / CST)
  'EGP_SYSTEM_ITEMS_B',
  'EGP_SYSTEM_ITEMS_TL',
  'EGP_CATEGORIES_B',
  'EGP_ITEM_CATEGORIES',
  'INV_ORG_PARAMETERS',
  'INV_MATERIAL_TXNS',
  'INV_ONHAND_QUANTITIES_DETAIL',
  'INV_SUBINVENTORIES_B',
  'DOO_HEADERS_ALL',
  'DOO_LINES_ALL',
  'DOO_FULFILL_LINES_ALL',
  'WSH_DELIVERY_DETAILS',
  'WSH_NEW_DELIVERIES',
  'CST_COST_DISTRIBUTIONS',
  'CST_COST_DISTRIBUTION_LINES',
  'CST_INV_TRANSACTIONS',
  // Projects (PJF / PJC / PJB)
  'PJF_PROJECTS_ALL_B',
  'PJF_PROJECTS_ALL_TL',
  'PJF_TASKS_V',
  'PJF_EXP_TYPES_B',
  'PJC_EXP_ITEMS_ALL',
  'PJC_COST_DIST_LINES_ALL',
  'PJB_INVOICE_HEADERS',
  'PJB_INVOICE_LINES',
  // CX Sales
  'MOO_OPTY',
  'MOO_REVN',
  'ZCA_SALES_ACCOUNTS',
])

const GENERIC_SKIP_PK_COLS = new Set([
  'NAME',
  'CODE',
  'ID',
  'TYPE',
  'STATUS',
  'SOURCE',
  'LANGUAGE',
  'SHORT_NAME',
  'LOOKUP_CODE',
  'LOOKUP_TYPE',
  'MEANING',
  'DESCRIPTION',
  'VALUE',
  'REQUEST_ID',
  'ORG_ID',
  'ORGANIZATION_ID',
  'APPLICATION_ID',
  'ENTERPRISE_ID',
  'SET_ID',
  'BUSINESS_GROUP_ID',
  'OBJECT_VERSION_NUMBER',
  'EFFECTIVE_START_DATE',
  'EFFECTIVE_END_DATE',
])

const TEMP_OR_AUDIT_TABLE_RE = /(_GT|_T|_TMP|_INT|_INTERFACE|_ITF|_HIST|_HISTORY|_AUDIT|_ARCHIVE|_DRAFT_ALL|_)$/

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

async function fetchCached(url, cacheKey, retries = 2) {
  const safePath = path.join(CACHE_DIR, cacheKey)
  if (fs.existsSync(safePath)) {
    return fs.readFileSync(safePath, 'utf8')
  }
  ensureDir(path.dirname(safePath))
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 20000)
      const res = await fetch(url, {
        headers: { 'User-Agent': 'FusionAtlas-MetadataBuilder/1.0' },
        signal: controller.signal,
      })
      clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      const text = await res.text()
      fs.writeFileSync(safePath, text, 'utf8')
      return text
    } catch (err) {
      if (attempt === retries) throw err
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)))
    }
  }
  return ''
}

function parseToc(html, book) {
  const $ = cheerio.load(html)
  const entries = []

  // Walk nested <li> structure to capture official Oracle module names (e.g. "Payables", "Subledger Accounting")
  $('article ul li').each((_, li) => {
    const $li = $(li)
    const directA = $li.children('a').first()
    if (!directA.length) return
    const href = directA.attr('href') || ''
    const title = directA.text().trim()
    if (!/^[A-Z][A-Z0-9_]+$/.test(title)) return
    const fileMatch = href.match(/^([a-z0-9]+-\d+\.html)/i)
    if (!fileMatch) return

    // Walk up ancestor <li> tags to find section ("Tables"/"Views") and module title
    let sectionType = null
    let moduleName = book.pillar
    const parents = $li.parents('li')
    parents.each((__, pLi) => {
      const label = $(pLi)
        .children('span.wrap, a')
        .first()
        .text()
        .replace(/^\d+(\.\d+)*\s+/, '')
        .trim()
      if (!label) return
      if (label === 'Tables' || label === 'Views') {
        sectionType = label === 'Views' ? 'VIEW' : 'TABLE'
      } else if (moduleName === book.pillar && label !== 'Overview') {
        moduleName = label
      }
    })

    const guessedType =
      sectionType || (/(_V|_VL|_FV|_DFV|_KFV)$/.test(title) ? 'VIEW' : 'TABLE')

    entries.push({
      name: title,
      pillar: book.pillar,
      bookId: book.id,
      bookCode: book.bookCode,
      module: moduleName,
      objectType: guessedType,
      href: fileMatch[1],
      docUrl: `${book.baseUrl}/${fileMatch[1]}`,
    })
  })

  return entries
}

function cleanText(str) {
  return (str || '').replace(/\s+/g, ' ').trim()
}

function formatOracleType(dataType, length, precision) {
  const dt = (dataType || '').toUpperCase().trim()
  if (!dt) return ''
  if (dt === 'NUMBER') {
    if (precision && precision !== '0') return `NUMBER(${precision})`
    if (length && length !== '0') return `NUMBER(${length})`
    return 'NUMBER'
  }
  if (dt === 'VARCHAR2' || dt === 'CHAR' || dt === 'RAW') {
    return length ? `${dt}(${length})` : dt
  }
  return dt
}

function parseObjectPage(html, tocEntry) {
  const $ = cheerio.load(html)
  const sections = $('section')

  // Description: intro paragraph(s) inside main article body before first section
  let description = ''
  const articleBody = $('article .body, article div[class*="body"], article').first()
  articleBody.children('p').each((_, p) => {
    const t = cleanText($(p).text())
    if (t && !t.startsWith('Schema:') && t.length > 5) {
      description = description ? `${description} ${t}` : t
    }
  })

  let schema = 'FUSION'
  let owner = tocEntry.name.split('_')[0]
  let objectType = tocEntry.objectType
  let tablespace = ''
  let primaryKey = null
  const columns = []
  const officialForeignKeys = []
  const indexes = []
  let viewSql = null

  sections.each((_, sec) => {
    const $sec = $(sec)
    const heading = cleanText($sec.find('h1, h2, h3, h4').first().text())

    if (heading === 'Details') {
      $sec.find('p, li').each((__, el) => {
        const t = cleanText($(el).text())
        if (t.startsWith('Schema:')) schema = t.replace('Schema:', '').trim()
        else if (t.startsWith('Object owner:')) owner = t.replace('Object owner:', '').trim()
        else if (t.startsWith('Object type:')) objectType = t.replace('Object type:', '').trim().toUpperCase()
        else if (t.startsWith('Tablespace:')) tablespace = t.replace('Tablespace:', '').trim()
      })
    } else if (heading === 'Primary Key') {
      const row = $sec.find('tbody tr').first()
      if (row.length) {
        const tds = row.find('td').map((__, td) => cleanText($(td).text())).get()
        if (tds.length >= 2 && tds[1]) {
          const pkCols = tds[1]
            .split(/[,\s]+/)
            .map((c) => c.trim().toUpperCase())
            .filter(Boolean)
          if (pkCols.length) {
            primaryKey = { name: tds[0] || `${tocEntry.name}_PK`, columns: pkCols }
          }
        }
      }
    } else if (heading === 'Columns') {
      const headers = $sec
        .find('thead th')
        .map((__, th) => cleanText($(th).text()).toLowerCase())
        .get()
      const idxName = headers.findIndex((h) => h === 'name')
      const idxType = headers.findIndex((h) => h.includes('datatype'))
      const idxLen = headers.findIndex((h) => h === 'length')
      const idxPrec = headers.findIndex((h) => h === 'precision')
      const idxNN = headers.findIndex((h) => h.includes('not-null'))
      const idxComm = headers.findIndex((h) => h.includes('comment'))

      $sec.find('tbody tr').each((__, tr) => {
        const tds = $(tr)
          .find('td')
          .map((___, td) => cleanText($(td).text()))
          .get()
        if (!tds.length) return

        // View pages sometimes list all column names inside a single cell separated by whitespace
        if (headers.length === 1 && idxName === 0 && tds[0].includes(' ')) {
          for (const colName of tds[0].split(/\s+/)) {
            const c = colName.trim().toUpperCase()
            if (c) {
              columns.push({
                name: c,
                type: 'VIEW_COL',
                notNull: false,
                description: '',
              })
            }
          }
          return
        }

        const colName = (tds[idxName >= 0 ? idxName : 0] || '').toUpperCase()
        if (!colName) return
        const rawType = idxType >= 0 ? tds[idxType] : ''
        const rawLen = idxLen >= 0 ? tds[idxLen] : ''
        const rawPrec = idxPrec >= 0 ? tds[idxPrec] : ''
        const notNull = idxNN >= 0 ? /^yes|y|true$/i.test(tds[idxNN] || '') : false
        const colDesc = idxComm >= 0 ? tds[idxComm] || '' : ''

        columns.push({
          name: colName,
          type: formatOracleType(rawType, rawLen, rawPrec) || rawType || 'VARCHAR2',
          notNull,
          description: colDesc,
        })
      })
    } else if (heading === 'Foreign Keys') {
      $sec.find('tbody tr').each((__, tr) => {
        const tds = $(tr)
          .find('td')
          .map((___, td) => cleanText($(td).text()))
          .get()
        if (tds.length < 3) return
        const srcTable = tds[0].toUpperCase()
        const tgtTable = tds[1].toUpperCase()
        const fkCols = tds[2]
          .split(/[,\s]+/)
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
        if (srcTable && tgtTable && fkCols.length) {
          officialForeignKeys.push({
            from: srcTable,
            to: tgtTable,
            fromCols: fkCols,
          })
        }
      })
    } else if (heading === 'Indexes') {
      $sec.find('tbody tr').each((__, tr) => {
        const tds = $(tr)
          .find('td')
          .map((___, td) => cleanText($(td).text()))
          .get()
        if (tds.length < 4) return
        const idxName = tds[0]
        const unique = /^unique$/i.test(tds[1] || '')
        const idxCols = (tds[3] || '')
          .split(/[,\s]+/)
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
        if (idxName && idxCols.length) {
          indexes.push({ name: idxName, unique, columns: idxCols })
        }
      })
    } else if (heading === 'Query') {
      const sqlText = cleanText($sec.find('tbody td, pre, code').first().text())
      if (sqlText && /SELECT\s/i.test(sqlText)) {
        viewSql = sqlText
      }
    }
  })

  return {
    name: tocEntry.name,
    pillar: tocEntry.pillar,
    module: tocEntry.module,
    app: (owner || tocEntry.name.split('_')[0]).toUpperCase(),
    schema,
    type: objectType === 'VIEW' ? 'VIEW' : 'TABLE',
    tablespace,
    description,
    docUrl: tocEntry.docUrl,
    primaryKey,
    columns,
    officialForeignKeys,
    indexes,
    viewSql,
  }
}

/**
 * OFJDBC-inspired View-SQL Join Miner:
 * Parses Oracle view SELECT ... FROM ... WHERE / JOIN ON statements to extract
 * real table-to-table equality joins verified by Oracle's own view definitions.
 */
function mineViewJoins(parsedObjects, objectMap) {
  // pairKey ("A|B|colA=colB") -> { t1, t2, pairs: Map<string, Set<viewName>> }
  const pairEvidence = new Map()

  for (const obj of parsedObjects) {
    if (obj.type !== 'VIEW' || !obj.viewSql) continue
    const sql = obj.viewSql
      .replace(/--[^\n]*/g, ' ')
      .replace(/\/\*[\s\S]*?\*\//g, ' ')
      .replace(/\s+/g, ' ')

    // Extract alias -> TABLE_NAME from FROM / JOIN clauses
    const aliasMap = new Map()
    const tableRefRe = /\b(?:FROM|JOIN|,)\s+(?:[A-Z0-9_]+\.)?([A-Z][A-Z0-9_]{2,})(?:\s+(?:AS\s+)?([A-Z][A-Z0-9_]{0,20}))?\b/gi
    let m
    while ((m = tableRefRe.exec(sql)) !== null) {
      const tbl = m[1].toUpperCase()
      if (!objectMap.has(tbl)) continue
      const rawAlias = (m[2] || '').toUpperCase()
      const reserved = new Set([
        'WHERE',
        'ON',
        'INNER',
        'LEFT',
        'RIGHT',
        'FULL',
        'OUTER',
        'CROSS',
        'JOIN',
        'AND',
        'OR',
        'GROUP',
        'ORDER',
        'HAVING',
        'UNION',
        'CONNECT',
        'START',
        'SET',
      ])
      const alias = rawAlias && !reserved.has(rawAlias) ? rawAlias : tbl
      aliasMap.set(alias, tbl)
      aliasMap.set(tbl, tbl)
    }

    if (aliasMap.size < 2) continue

    // Extract plain column equality joins: alias1.col1 = alias2.col2 (allowing Oracle (+) outer join syntax)
    const eqRe = /\b([A-Z][A-Z0-9_]*)\.([A-Z][A-Z0-9_]*)\s*(?:\(\+\))?\s*=\s*([A-Z][A-Z0-9_]*)\.([A-Z][A-Z0-9_]*)\s*(?:\(\+\))?/gi
    const joinsInView = new Map() // "T1|T2" -> Array<[c1, c2]>
    while ((m = eqRe.exec(sql)) !== null) {
      const t1 = aliasMap.get(m[1].toUpperCase())
      const c1 = m[2].toUpperCase()
      const t2 = aliasMap.get(m[3].toUpperCase())
      const c2 = m[4].toUpperCase()
      if (!t1 || !t2 || t1 === t2) continue
      const o1 = objectMap.get(t1)
      const o2 = objectMap.get(t2)
      if (!o1?.colSet.has(c1) || !o2?.colSet.has(c2)) continue

      // Canonical ordering
      const [leftT, leftC, rightT, rightC] =
        t1 < t2 ? [t1, c1, t2, c2] : [t2, c2, t1, c1]
      const key = `${leftT}|${rightT}`
      if (!joinsInView.has(key)) joinsInView.set(key, new Map())
      joinsInView.get(key).set(`${leftC}=${rightC}`, [leftC, rightC])
    }

    for (const [key, colPairsMap] of joinsInView.entries()) {
      const [tA, tB] = key.split('|')
      const oA = objectMap.get(tA)
      const oB = objectMap.get(tB)
      const pairs = [...colPairsMap.values()]

      const pkA = oA.primaryKey?.columns || []
      const pkB = oB.primaryKey?.columns || []
      const colsA = new Set(pairs.map((p) => p[0]))
      const colsB = new Set(pairs.map((p) => p[1]))

      const aIsParent = pkA.length > 0 && pkA.every((c) => colsA.has(c))
      const bIsParent = pkB.length > 0 && pkB.every((c) => colsB.has(c))

      let childT = null
      let parentT = null
      let fromCols = []
      let toCols = []

      if (aIsParent && !bIsParent) {
        parentT = tA
        childT = tB
        for (const pkCol of pkA) {
          const pair = pairs.find((p) => p[0] === pkCol)
          if (pair) {
            fromCols.push(pair[1])
            toCols.push(pair[0])
          }
        }
      } else if (bIsParent && !aIsParent) {
        parentT = tB
        childT = tA
        for (const pkCol of pkB) {
          const pair = pairs.find((p) => p[1] === pkCol)
          if (pair) {
            fromCols.push(pair[0])
            toCols.push(pair[1])
          }
        }
      } else if (aIsParent && bIsParent) {
        // 1:1 extension table (e.g. _TL -> _B, _RECON -> base)
        if (tA.startsWith(tB) || (tA.endsWith('_TL') && tB.endsWith('_B'))) {
          childT = tA
          parentT = tB
          fromCols = pairs.map((p) => p[0])
          toCols = pairs.map((p) => p[1])
        } else if (tB.startsWith(tA) || (tB.endsWith('_TL') && tA.endsWith('_B'))) {
          childT = tB
          parentT = tA
          fromCols = pairs.map((p) => p[1])
          toCols = pairs.map((p) => p[0])
        }
      }

      if (!childT || !parentT || !fromCols.length) continue
      const edgeSig = `${childT}->${parentT}:${fromCols.join(',')}=${toCols.join(',')}`
      if (!pairEvidence.has(edgeSig)) {
        pairEvidence.set(edgeSig, {
          from: childT,
          to: parentT,
          fromCols,
          toCols,
          views: new Set(),
        })
      }
      pairEvidence.get(edgeSig).views.add(obj.name)
    }
  }

  return [...pairEvidence.values()].map((item) => ({
    from: item.from,
    to: item.to,
    fromCols: item.fromCols,
    toCols: item.toCols,
    viewCount: item.views.size,
    exampleViews: [...item.views].slice(0, 5),
  }))
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length)
  let nextIdx = 0
  let done = 0
  async function worker() {
    while (true) {
      const idx = nextIdx++
      if (idx >= items.length) break
      results[idx] = await fn(items[idx], idx)
      done++
      if (done % 250 === 0 || done === items.length) {
        process.stdout.write(`\r  Fetched ${done}/${items.length} Oracle 26D pages...`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  if (items.length > 0) process.stdout.write('\n')
  return results
}

async function main() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((arg) => {
      const [k, v] = arg.replace(/^--/, '').split('=')
      return [k, v ?? 'true']
    }),
  )
  const mode = args.mode || (args.pillars ? 'pillars' : 'poc')
  const requestedPillars = args.pillars ? new Set(args.pillars.split(',')) : null

  const activeBooks = requestedPillars
    ? BOOKS.filter((b) => requestedPillars.has(b.id))
    : BOOKS

  console.log(`\nFusionAtlas Oracle 26D Extractor — mode="${mode}" (${activeBooks.length} books)`)
  ensureDir(CACHE_DIR)
  ensureDir(OUT_DIR)
  ensureDir(MODULES_DIR)

  // 1. Fetch & parse all TOCs
  const allTocEntries = []
  const tocByName = new Map()
  for (const book of activeBooks) {
    console.log(`  Loading TOC: ${book.pillar} (${book.bookCode})...`)
    const tocHtml = await fetchCached(`${book.baseUrl}/toc.htm`, `${book.bookCode}/toc.htm`)
    const entries = parseToc(tocHtml, book)
    console.log(`    -> ${entries.length} documented objects`)
    for (const e of entries) {
      if (!tocByName.has(e.name)) {
        tocByName.set(e.name, e)
        allTocEntries.push(e)
      }
    }
  }
  console.log(`Total indexed across Oracle 26D TOCs: ${tocByName.size} unique objects`)

  // 2. Select objects to fetch
  let targetEntries = []
  if (mode === 'all' || mode === 'pillars') {
    targetEntries = allTocEntries
  } else {
    // POC mode: fetch curated cross-pillar seeds + views referencing AP/XLA/GL/PO/PER/EGP
    const selected = new Set()
    for (const seed of POC_SEEDS) {
      if (tocByName.has(seed)) selected.add(seed)
    }
    // Also include official views in AP / XLA / GL / PO / POZ / AR / PER / EGP for real View-SQL mining!
    let viewCount = 0
    for (const e of allTocEntries) {
      if (
        e.objectType === 'VIEW' &&
        /^(AP_|XLA_|GL_|PO_|POZ_|RA_|AR_|ZX_|PER_|EGP_|PJF_|PJC_)/.test(e.name) &&
        viewCount < 160
      ) {
        selected.add(e.name)
        viewCount++
      }
    }
    targetEntries = [...selected].map((n) => tocByName.get(n))
  }

  console.log(`\nPhase 1: Fetching ${targetEntries.length} Oracle 26D object pages...`)
  const concurrency = mode === 'all' ? 28 : 16
  const fetchedRaw = await runPool(targetEntries, concurrency, async (entry) => {
    try {
      const html = await fetchCached(entry.docUrl, `${entry.bookCode}/${entry.href}`)
      return parseObjectPage(html, entry)
    } catch (err) {
      return null
    }
  })

  const parsedMap = new Map()
  for (const obj of fetchedRaw) {
    if (obj) parsedMap.set(obj.name, obj)
  }

  // In POC mode, auto-fetch 1-hop official FK targets so zero documented FKs dangle!
  if (mode === 'poc') {
    const missingTargets = new Set()
    for (const obj of parsedMap.values()) {
      for (const fk of obj.officialForeignKeys) {
        if (!parsedMap.has(fk.to) && tocByName.has(fk.to)) {
          missingTargets.add(fk.to)
        }
      }
    }
    // Also ensure all tables referenced by curated bridges are fetched
    const bridgesJson = JSON.parse(fs.readFileSync(path.join(__dirname, 'bridges.json'), 'utf8'))
    for (const b of bridgesJson.bridges) {
      if (!parsedMap.has(b.from) && tocByName.has(b.from)) missingTargets.add(b.from)
      if (!parsedMap.has(b.to) && tocByName.has(b.to)) missingTargets.add(b.to)
    }

    if (missingTargets.size > 0) {
      console.log(
        `\nPhase 1b: Auto-fetching ${missingTargets.size} referenced FK/bridge target tables...`,
      )
      const extraEntries = [...missingTargets].map((n) => tocByName.get(n))
      const extraRaw = await runPool(extraEntries, 12, async (entry) => {
        try {
          const html = await fetchCached(entry.docUrl, `${entry.bookCode}/${entry.href}`)
          return parseObjectPage(html, entry)
        } catch {
          return null
        }
      })
      for (const obj of extraRaw) {
        if (obj) parsedMap.set(obj.name, obj)
      }
    }
  }

  // Build quick lookup helper with column Set
  const parsedList = [...parsedMap.values()].sort((a, b) => a.name.localeCompare(b.name))
  const objectMap = new Map()
  for (const obj of parsedList) {
    objectMap.set(obj.name, {
      ...obj,
      colSet: new Set(obj.columns.map((c) => c.name)),
    })
  }

  console.log(`\nPhase 2: Building 4-Tier Verified Relationship Graph (${parsedList.length} objects)...`)
  const edges = []
  const edgeDedup = new Set() // "FROM|TO|fromCols|toCols"

  function addEdge(edge) {
    const src = objectMap.get(edge.from)
    const tgt = objectMap.get(edge.to)
    if (!src || !tgt) return false
    if (!edge.fromCols.length || !edge.toCols.length) return false
    if (edge.fromCols.length !== edge.toCols.length) return false
    // Strict accuracy guard: every column must genuinely exist in both tables!
    if (!edge.fromCols.every((c) => src.colSet.has(c))) return false
    if (!edge.toCols.every((c) => tgt.colSet.has(c))) return false

    const sig = `${edge.from}|${edge.to}|${edge.fromCols.join(',')}|${edge.toCols.join(',')}`
    if (edgeDedup.has(sig)) return false
    edgeDedup.add(sig)
    edges.push({
      id: `e_${edges.length + 1}`,
      ...edge,
    })
    return true
  }

  // --- TIER 1: Official Documented Foreign Keys ---
  let tier1Count = 0
  for (const obj of parsedList) {
    for (const fk of obj.officialForeignKeys) {
      const target = objectMap.get(fk.to)
      if (!target) continue
      // Resolve target columns: match target PK if arity matches, else match same-named columns
      let toCols = null
      const tgtPk = target.primaryKey?.columns || []
      if (tgtPk.length === fk.fromCols.length) {
        // Reorder target PK columns if names overlap cleanly
        if (fk.fromCols.every((c) => tgtPk.includes(c))) {
          toCols = [...fk.fromCols]
        } else {
          toCols = [...tgtPk]
        }
      } else if (fk.fromCols.every((c) => target.colSet.has(c))) {
        toCols = [...fk.fromCols]
      } else if (tgtPk.length > 0 && fk.fromCols.length === 1) {
        // Composite PK on parent where FK references leading ID column (e.g. date-tracked _F tables)
        const idPkCol = tgtPk.find((c) => c.endsWith('_ID')) || tgtPk[0]
        toCols = [idPkCol]
      }
      if (!toCols) continue
      const ok = addEdge({
        from: fk.from,
        to: fk.to,
        fromCols: fk.fromCols,
        toCols,
        tier: 'official',
        cardinality: fk.from === fk.to ? 'N:1' : 'N:1',
        evidence: 'Oracle 26D Official Documentation (Foreign Keys)',
      })
      if (ok) tier1Count++
    }
  }

  // --- TIER 2: View-SQL Mined Joins (OFJDBC methodology, run offline on Oracle 26D Views) ---
  let tier2Count = 0
  const mined = mineViewJoins(parsedList, objectMap)
  for (const m of mined) {
    const ok = addEdge({
      from: m.from,
      to: m.to,
      fromCols: m.fromCols,
      toCols: m.toCols,
      tier: 'view',
      cardinality: 'N:1',
      viewCount: m.viewCount,
      evidence: `Verified in ${m.viewCount} Oracle view(s): ${m.exampleViews.join(', ')}`,
    })
    if (ok) tier2Count++
  }

  // --- TIER 3: Curated Polymorphic / Architectural Bridges ---
  let tier3Count = 0
  const bridgesJson = JSON.parse(fs.readFileSync(path.join(__dirname, 'bridges.json'), 'utf8'))
  for (const b of bridgesJson.bridges) {
    const ok = addEdge({
      from: b.from,
      to: b.to,
      fromCols: b.fromCols,
      toCols: b.toCols,
      tier: 'bridge',
      cardinality: b.cardinality || 'N:1',
      label: b.label,
      filter: b.filter || undefined,
      evidence: b.reference,
      description: b.description,
    })
    if (ok) tier3Count++
  }

  // --- TIER 4: Strict Same-Module Name-Inferred Keys (OFJDBC NAM_ rules) ---
  let tier4Count = 0
  const modulePkMap = new Map() // "APP|sortedPkCols" -> [parentTableName, ...]
  const validParents = []
  for (const obj of parsedList) {
    if (obj.type !== 'TABLE') continue
    if (TEMP_OR_AUDIT_TABLE_RE.test(obj.name)) continue
    const pk = obj.primaryKey?.columns || []
    if (!pk.length || pk.length > 4) continue
    if (pk.length === 1 && GENERIC_SKIP_PK_COLS.has(pk[0])) continue
    const sig = `${obj.app}|${[...pk].sort().join(',')}`
    if (!modulePkMap.has(sig)) modulePkMap.set(sig, [])
    modulePkMap.get(sig).push(obj)
    validParents.push({ obj, pk, sig })
  }

  // Keep only unambiguous PK signatures within the same application owner
  const uniqueParentsByApp = new Map()
  for (const { obj, pk, sig } of validParents) {
    if (modulePkMap.get(sig).length !== 1) continue
    if (!uniqueParentsByApp.has(obj.app)) uniqueParentsByApp.set(obj.app, [])
    uniqueParentsByApp.get(obj.app).push({ parent: obj, pk })
  }

  // Also avoid matching pairs that already have ANY higher-tier edge in either direction
  const connectedPairs = new Set(
    edges.flatMap((e) => [`${e.from}|${e.to}`, `${e.to}|${e.from}`]),
  )

  for (const child of parsedList) {
    if (child.type !== 'TABLE' || TEMP_OR_AUDIT_TABLE_RE.test(child.name)) continue
    const candidates = uniqueParentsByApp.get(child.app) || []
    const childColSet = objectMap.get(child.name).colSet
    for (const { parent, pk } of candidates) {
      if (parent.name === child.name) continue
      if (connectedPairs.has(`${child.name}|${parent.name}`)) continue
      if (!pk.every((c) => childColSet.has(c))) continue
      // Don't create child->parent if child's PK is identical to parent's PK unless child extends parent name
      const childPk = child.primaryKey?.columns || []
      const samePk =
        childPk.length === pk.length && pk.every((c) => childPk.includes(c))
      if (samePk && !child.name.startsWith(parent.name)) continue

      const ok = addEdge({
        from: child.name,
        to: parent.name,
        fromCols: pk,
        toCols: pk,
        tier: 'inferred',
        cardinality: samePk ? '1:1' : 'N:1',
        evidence: `Same-module PK name match (${child.app}: ${pk.join(', ')})`,
      })
      if (ok) {
        connectedPairs.add(`${child.name}|${parent.name}`)
        tier4Count++
      }
    }
  }

  console.log(
    `  Relationships built: ${edges.length} total (Official: ${tier1Count}, View-Mined: ${tier2Count}, Bridges: ${tier3Count}, Inferred: ${tier4Count})`,
  )

  // Compute per-table relationship degree & active key columns for compact rendering
  const degreeMap = new Map()
  const fkColsByTable = new Map()
  for (const e of edges) {
    degreeMap.set(e.from, (degreeMap.get(e.from) || 0) + 1)
    degreeMap.set(e.to, (degreeMap.get(e.to) || 0) + 1)
    if (!fkColsByTable.has(e.from)) fkColsByTable.set(e.from, new Set())
    if (!fkColsByTable.has(e.to)) fkColsByTable.set(e.to, new Set())
    e.fromCols.forEach((c) => fkColsByTable.get(e.from).add(c))
    e.toCols.forEach((c) => fkColsByTable.get(e.to).add(c))
  }

  // 3. Emit static JSON files
  // 3a. catalog.json — lightweight object metadata + key columns + all edges (for instant canvas & pathfinding)
  const catalogTables = parsedList.map((obj) => {
    const pkSet = new Set(obj.primaryKey?.columns || [])
    const fkSet = fkColsByTable.get(obj.name) || new Set()
    // Store compact key-column type map so table cards render IMMEDIATELY before module JSON even finishes loading!
    const keyColumns = obj.columns
      .filter((c) => pkSet.has(c.name) || fkSet.has(c.name))
      .map((c) => ({
        n: c.name,
        t: c.type,
        nn: c.notNull ? 1 : 0,
        pk: pkSet.has(c.name) ? 1 : 0,
        fk: fkSet.has(c.name) ? 1 : 0,
      }))
    return {
      name: obj.name,
      pillar: obj.pillar,
      module: obj.module,
      app: obj.app,
      type: obj.type,
      desc: obj.description.slice(0, 180),
      docUrl: obj.docUrl,
      pk: obj.primaryKey?.columns || [],
      pkName: obj.primaryKey?.name || null,
      colCount: obj.columns.length,
      relCount: degreeMap.get(obj.name) || 0,
      isHub: (degreeMap.get(obj.name) || 0) >= 20,
      keyCols: keyColumns,
    }
  })

  // 3b. modules/{APP}.json — full columns, descriptions, indexes, view SQL per app (on-demand load)
  const byApp = new Map()
  for (const obj of parsedList) {
    if (!byApp.has(obj.app)) byApp.set(obj.app, {})
    byApp.get(obj.app)[obj.name] = {
      name: obj.name,
      schema: obj.schema,
      tablespace: obj.tablespace,
      description: obj.description,
      primaryKey: obj.primaryKey,
      columns: obj.columns,
      indexes: obj.indexes,
      viewSql: obj.viewSql,
    }
  }
  for (const [app, tablesObj] of byApp.entries()) {
    fs.writeFileSync(
      path.join(MODULES_DIR, `${app}.json`),
      JSON.stringify(tablesObj),
      'utf8',
    )
  }

  // 3c. columns-index.json — compact integer-indexed column -> table indices (75% smaller at 23K tables!)
  const tableNameList = parsedList.map((o) => o.name)
  const colIndexCompact = {}
  parsedList.forEach((obj, tableIdx) => {
    for (const c of obj.columns) {
      if (!colIndexCompact[c.name]) colIndexCompact[c.name] = []
      colIndexCompact[c.name].push(tableIdx)
    }
  })

  // 3d. manifest.json — stats & pillar breakdown
  const pillarStats = {}
  for (const t of catalogTables) {
    if (!pillarStats[t.pillar]) pillarStats[t.pillar] = { count: 0, apps: {} }
    pillarStats[t.pillar].count++
    pillarStats[t.pillar].apps[t.app] = (pillarStats[t.pillar].apps[t.app] || 0) + 1
  }

  const manifest = {
    version: '26D',
    mode,
    generatedAt: new Date().toISOString(),
    source: 'Oracle Fusion Cloud 26D Official Tables and Views Documentation (docs.oracle.com)',
    stats: {
      totalObjects: catalogTables.length,
      tables: catalogTables.filter((t) => t.type === 'TABLE').length,
      views: catalogTables.filter((t) => t.type === 'VIEW').length,
      modules: byApp.size,
      totalColumns: parsedList.reduce((acc, o) => acc + o.columns.length, 0),
      distinctColumns: Object.keys(colIndexCompact).length,
      relationships: {
        total: edges.length,
        official: tier1Count,
        view: tier2Count,
        bridge: tier3Count,
        inferred: tier4Count,
      },
    },
    pillars: pillarStats,
  }

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
  fs.writeFileSync(
    path.join(OUT_DIR, 'catalog.json'),
    JSON.stringify({ tables: catalogTables, edges }),
    'utf8',
  )
  fs.writeFileSync(
    path.join(OUT_DIR, 'columns-index.json'),
    JSON.stringify({ tables: tableNameList, cols: colIndexCompact }),
    'utf8',
  )

  console.log('\n=== Extraction Complete ===')
  console.log(JSON.stringify(manifest.stats, null, 2))
  console.log(`Output written to: ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
