"""Read-only HTTP checks against a local standalone build and the default site copy."""
from concurrent.futures import ThreadPoolExecutor
import json
import sys
from urllib.parse import urlsplit
import requests
from lxml import etree, html

base = 'http://127.0.0.1:' + str(int(sys.argv[1] if len(sys.argv)>1 else 3214))
host = 'https://auto1.ge'
def get(path, status=200):
    response=requests.get(base+path,timeout=15,allow_redirects=False)
    assert response.status_code==status,(path,response.status_code)
    return response

xml=etree.fromstring(get('/sitemap/pages.xml').content,etree.XMLParser(resolve_entities=False,no_network=True))
ns={'m':'http://www.sitemaps.org/schemas/sitemap/0.9','x':'http://www.w3.org/1999/xhtml'}
articles={}
for elem in xml.findall('m:url',ns):
    url=elem.findtext('m:loc',namespaces=ns)
    if '/blog/' not in url: continue
    links={a.get('hreflang'):a.get('href') for a in elem.findall('x:link',ns)}
    assert url.startswith(host+'/') and url not in articles
    articles[url]=links
assert len(articles)>=67, len(articles)
for lang,count in [('ka',(len(articles)-3)//2),('en',(len(articles)-3)//2),('ru',3)]:
    path=('' if lang=='ka' else '/'+lang)+'/blog'
    tree=html.fromstring(get(path).content.decode())
    anchors=tree.xpath('//main//a/@href')
    assert len(set(anchors))==count and all(host+u in articles for u in anchors)
    ld=json.loads(tree.xpath('//main//script[@type="application/ld+json"]/text()')[0])
    assert ld['numberOfItems']==count and len(tree.xpath('//h1'))==1

def inspect(url):
    page=html.fromstring(get(urlsplit(url).path).content.decode())
    assert len(page.xpath('//h1'))==1,url
    assert page.xpath('//link[@rel="canonical"]/@href')==[url],url
    assert page.xpath('//meta[@name="description"]/@content')[0],url
    langs={a.get('hreflang'):a.get('href') for a in page.xpath('//link[@hreflang]')}
    assert langs==articles[url] and langs[page.get('lang')]==url
    assert all(articles[target]==langs for target in langs.values())
    data=json.loads(page.xpath('//main//script[@type="application/ld+json"]/text()')[0])['@graph']
    post,crumbs=data
    assert post['@type']=='BlogPosting' and post['mainEntityOfPage']==url
    assert post['headline']==page.xpath('//h1')[0].text_content() and post['inLanguage']==page.get('lang')
    assert crumbs['@type']=='BreadcrumbList' and crumbs['itemListElement'][-1]['item']==url
    assert post['image'].startswith(host+'/assets/journal/') and page.xpath('//figure//img/@alt')[0]
    assert get(urlsplit(post['image']).path).headers['Content-Type'].startswith('image/webp')
    assert len([a for a in page.xpath('//main//a/@href') if host+a in articles])>=2
    return page.xpath('//title/text()')[0]

with ThreadPoolExecutor(4) as pool:
    titles=list(pool.map(inspect,articles))
assert len(set(titles))==len(titles)
for path in ['/blog/no-example','/en/blog/no-example','/ru/blog/us-car-import-cost','/does-not-exist','/ru/not-found']:
    get(path,404)
for path in ['/services','/en/services','/ru/services']:
    tree=html.fromstring(get(path).content.decode())
    assert any(json.loads(s).get('@type')=='Service' for s in tree.xpath('//main//script[@type="application/ld+json"]/text()'))
print('Passed: 3 journal indexes, all article URLs and unique titles, reciprocal alternates, canonicals, structured data, images, 3 service pages, 5 negative routes.')
