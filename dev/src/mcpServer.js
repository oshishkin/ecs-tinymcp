// MCP server definition and its tools
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { searchProducts, getProductsByIds, getProductsByIsbns, EcsApiError } from './ecsClient.js';

const storeParams = {
  storeId: z.number().int().optional().describe('Store ID (defaults to ECS_STORE_ID, e.g. 167206)'),
  catalogId: z.number().int().optional().describe('Catalog ID (defaults to 10002)'),
  langId: z.number().int().optional().describe('Language ID (defaults to -3, German)'),
};

const imageUrl = (key) => (key ? (key.startsWith('//') ? `https:${key}` : key) : undefined);

// Returns a normalized ISBN if the whole string is an ISBN-10/13 (hyphens/spaces allowed), otherwise null
export function asIsbn(value) {
  const s = value.replace(/[\s-]/g, '');
  return /^(97[89]\d{10}|\d{9}[\dXx])$/.test(s) ? s.toUpperCase() : null;
}

// HTML from descriptions -> readable plain text
function htmlToText(html) {
  if (!html) return undefined;
  const text = html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text || undefined;
}

// Short product card from search results
function compactSearchItem(p) {
  return {
    uniqueID: p.uniqueID,
    title: p.title,
    author: p.author1 || undefined,
    publisher: p.publishingHouse,
    year: p.yearOfPublication,
    isbn13: p.isbn13,
    productType: p.productType,
    price: p.formattedPrice ?? (p.price ? `${p.currency || 'EUR'} ${p.price}` : undefined),
    orderable: p.productOrderable,
    deliveryStatus: p.deliveryStatus?.trim(),
    image: imageUrl(p.imageKey),
    urlKeyword: p.urlkeyword,
  };
}

// Full product record (profile KNV_Catentry_detail)
function compactDetails(p) {
  const authors = [p.author1, p.author2, p.author3].filter(Boolean);
  return {
    uniqueID: p.uniqueID,
    title: p.title,
    subTitle: p.subTitle || undefined,
    author: p.completeAuthorName || authors[0],
    authors: authors.length > 1 ? authors : undefined,
    series: p.seriesInformation1 || undefined,
    publisher: p.publishingHouse,
    contributors: p.publisherText1 || undefined,
    year: p.yearOfPublication,
    isbn13: p.isbn13,
    productType: p.productType,
    binding: p.binding || undefined,
    language: p.languageKey || undefined,
    pages: p.pageNumber || undefined,
    ageGroup: p.ageDetail || undefined,
    price: p.price ? `${p.currency || 'EUR'} ${p.price}` : undefined,
    orderable: p.productOrderable,
    deliveryStatus: p.deliveryStatus?.trim(),
    shortDescription: p.shortDescription || undefined,
    description: htmlToText(p.contentDescription),
    keywords: p.buzzKeywords?.length ? p.buzzKeywords : undefined,
    rating: p.totalReviewCount ? { average: p.averageReviewRating, count: p.totalReviewCount } : undefined,
    image: imageUrl(p.imageKey),
    urlKeyword: p.urlkeyword,
  };
}

const json = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }] });

function errorResult(err) {
  const details = err instanceof EcsApiError
    ? { message: err.message, status: err.status, body: err.body }
    : { message: String(err?.message || err) };
  return { isError: true, content: [{ type: 'text', text: JSON.stringify(details, null, 2) }] };
}

// Loads detailed records and merges them into the given products, keeping their order
async function withDetails(products, store, raw) {
  if (!products.length) return [];
  const details = await getProductsByIds({ productIds: products.map((p) => p.uniqueID), ...store });
  const byId = new Map((details?.products || []).map((p) => [p.uniqueID, p]));
  return products.map((p) => {
    const d = byId.get(p.uniqueID);
    if (!d) return raw ? p : compactSearchItem(p);
    // Price/availability from the search response take precedence
    return raw
      ? { ...d, ...p }
      : { ...compactDetails(d), price: compactSearchItem(p).price, deliveryStatus: p.deliveryStatus?.trim() };
  });
}

export function createMcpServer() {
  const server = new McpServer({ name: 'ecs-search', version: '0.3.0' });

  server.registerTool(
    'search_products',
    {
      title: 'Search products',
      description:
        'Full-text search for products (books, e-books, etc.) in the Kolibri360 catalog. ' +
        'Searches by title, author, keywords; a query that is an ISBN-10/13 is looked up directly. ' +
        'Returns short product cards with uniqueID. ' +
        'includeDetails=true also loads descriptions and details (one extra request).',
      inputSchema: {
        query: z.string().trim().min(1).describe('Search text or ISBN'),
        pageSize: z.number().int().min(1).max(50).default(10).describe('Products per page (1-50)'),
        pageNumber: z.number().int().min(1).default(1).describe('Page number, starting at 1'),
        available: z.boolean().optional().describe('Only available products'),
        newProduct: z.boolean().optional().describe('Only new releases'),
        priceMin: z.number().min(0).optional().describe('Minimum price, EUR'),
        priceMax: z.number().min(0).optional().describe('Maximum price, EUR'),
        includeDetails: z.boolean().default(false).describe('Add descriptions and product details'),
        raw: z.boolean().default(false).describe('Return API records without trimming fields'),
        ...storeParams,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ includeDetails, raw, ...args }) => {
      const store = { storeId: args.storeId, catalogId: args.catalogId, langId: args.langId };
      try {
        const isbn = asIsbn(args.query);
        let data;
        let products;
        let note;

        if (isbn) {
          data = await getProductsByIsbns({ isbns: [isbn], ...store });
          products = Array.isArray(data?.products) ? data.products : [];
        } else {
          // The API returns {} for a page with exactly one product, so never ask for fewer than 2
          data = await searchProducts({ ...args, pageSize: Math.max(args.pageSize, 2) });
          products = (Array.isArray(data?.products) ? data.products : []).slice(0, args.pageSize);
          if (data && !('count' in data) && !data.products) {
            note =
              'The API returned an empty object. This happens when the result page contains exactly one product ' +
              '(an API quirk). Try a broader or different query, or search by ISBN.';
          }
        }

        products = includeDetails
          ? await withDetails(products, store, raw)
          : raw ? products : products.map(compactSearchItem);

        return json({
          query: args.query,
          lookup: isbn ? 'isbn' : 'fulltext',
          totalCount: Number(data?.count ?? products.length),
          pageNumber: isbn ? 1 : args.pageNumber,
          pageSize: args.pageSize,
          products,
          note,
        });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  server.registerTool(
    'get_product_details',
    {
      title: 'Product details',
      description:
        'Full product data by uniqueID (from search_products) and/or ISBN: description, blurb, series, binding, ' +
        'language, page count, age group, keywords, rating. Up to 50 identifiers per call.',
      inputSchema: {
        productIds: z.array(z.string().min(1)).max(50).default([]).describe('Product uniqueIDs'),
        isbns: z.array(z.string().min(1)).max(50).default([]).describe('ISBN-10/13, hyphens allowed'),
        raw: z.boolean().default(false).describe('Return API records without trimming fields'),
        ...storeParams,
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ productIds, isbns, raw, ...store }) => {
      if (!productIds.length && !isbns.length) {
        return errorResult(new Error('Provide at least one productId or ISBN.'));
      }
      if (productIds.length + isbns.length > 50) {
        return errorResult(new Error('At most 50 identifiers per call.'));
      }
      try {
        const notFound = [];
        const ids = new Set(productIds);

        if (isbns.length) {
          const normalized = isbns.map((i) => ({ input: i, isbn: asIsbn(i) }));
          normalized.filter((n) => !n.isbn).forEach((n) => notFound.push(n.input));
          const valid = normalized.filter((n) => n.isbn);
          if (valid.length) {
            const res = await getProductsByIsbns({ isbns: valid.map((n) => n.isbn), ...store });
            const found = res?.products || [];
            found.forEach((p) => ids.add(p.uniqueID));
            const foundIsbns = new Set(found.map((p) => String(p.isbn13 || '').replace(/-/g, '')));
            valid.filter((n) => !foundIsbns.has(n.isbn)).forEach((n) => notFound.push(n.input));
          }
        }

        let products = [];
        if (ids.size) {
          const data = await getProductsByIds({ productIds: [...ids], ...store });
          products = Array.isArray(data?.products) ? data.products : [];
          const found = new Set(products.map((p) => p.uniqueID));
          productIds.filter((id) => !found.has(id)).forEach((id) => notFound.push(id));
        }

        return json({ products: raw ? products : products.map(compactDetails), notFound });
      } catch (err) {
        return errorResult(err);
      }
    },
  );

  return server;
}
