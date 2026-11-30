from collections import Counter
from hashlib import sha256
from pathlib import Path
import json
import re
import lxml.html

root = Path(__file__).parent
compact = lambda text: ' '.join(text.split())

def read_publisher(path):
    body = path.read_bytes()
    document = lxml.html.fromstring(body.decode())
    main, = document.xpath('//main')
    return {
        "entitySha256": sha256(body).hexdigest(),
        "documentLang": document.get('lang'),
        "title": compact(' '.join(document.xpath('//head/title/text()'))),
        "hiddenContentUnits": len(main.xpath('.//*[@hidden or @aria-hidden="true"]')),
        "mainTextSha256": sha256(compact(main.text_content()).encode()).hexdigest(),
    }

def status(file):
    return list(map(int,re.findall(r'^HTTP/[^ ]+ (\d{3})',file.read_text(),re.M)))[-1]

localized = {}
for line in (root/'localized-targets.tsv').read_text().splitlines():
    identity, stage_target, local_target = line.split('\t')
    localized[identity] = (stage_target, local_target)
results = []
for row in json.loads((root/'rows.json').read_text()):
    source, identity = row['source'], row['id']
    key = sha256(source.encode()).hexdigest()[:24]
    attempt, = json.loads((root/'raw'/f'{key}.receipt.json').read_text())['attempts']
    staged = read_publisher(root/'raw'/f'{key}-direct.entity.bin')
    assert staged['entitySha256'] == attempt['entitySha256'] and attempt['status'] == 200
    result = {'id': identity, 'name': row['name'], 'source': source, 'stagingFinalUrl': attempt['finalUrl'],
              'staging': staged, 'defaultLocalResponseStatus':status(root/f'{identity}.headers')}
    if identity in localized:
        stage_url, local_url = localized[identity]
        assert attempt['finalUrl'] == stage_url and result['defaultLocalResponseStatus'] == 307
        explicit = {}
        for label,url in (('staging-target','stage'),('local-target','local')):
            assert status(root/f'{identity}.{url}.headers') == 200
            explicit[label] = read_publisher(root/f'{identity}.{url}.html')
        assert explicit['staging-target']['mainTextSha256'] != explicit['local-target']['mainTextSha256']
        result.update({'localRedirectUrl':local_url, 'independentExplicitTargets':explicit,
                       'conclusion':'locale_dependent_redirect_and_distinct_document_text'})
    else:
        local = read_publisher(root/f'{identity}.html')
        assert result['defaultLocalResponseStatus'] == 200
        result.update({'localPublisher':local, 'mainMatches':staged['mainTextSha256']==local['mainTextSha256'],
                       'conclusion':'authoritative_scope_needs_independent_review'})
    results.append(result)
print(json.dumps({'rows': results, 'conclusions':Counter(r['conclusion'] for r in results)},indent=2,ensure_ascii=False))
