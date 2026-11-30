import {readFileSync} from 'node:fs';
import {load} from 'cheerio';
import {extractPdfPolicyHtml} from '../../../src/lib/pdfPolicy.ts';
import {extractEngineBody} from '../../../src/lib/engine/acquisition.ts';

const source = 'https://d1.awsstatic.com/legal/aws-dpa/aws-dpa.pdf';
const body = await extractPdfPolicyHtml(Uint8Array.from(readFileSync(process.argv[2])));
const $ = load(body);
const extraction = extractEngineBody(body, source);
console.log(JSON.stringify({
  derivedAnchors: $('a[href]').length,
  derivedPages: $('section[data-pw-pdf-page]').length,
  extractedTextSha256:extraction.document.hash,
  extractedCharacters:extraction.document.text.length,
  extractionIssueCodes:extraction.extraction?.issues?.map(issue => issue.reason) ?? [],
},null,2));
