"""Read-only acceptance checks against the isolated demo with discovery-preview.mjs."""
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET
from lxml import html
import requests
base='http://127.0.0.1:3247'
def get(path, **kwargs):
    return requests.get(base+path,timeout=15,allow_redirects=False,**kwargs)
def page(path):
    r=get(path)
    assert r.status_code==200,(path, r.status_code)
    return html.fromstring(r.content.decode())
links=[url.text for url in ET.fromstring(get('/sitemap/pages.xml').content).findall('./*/{*}loc')]
assert len(set(links))==len(links) and not any('/saved' in u for u in links)
models=[u for u in links if '/models/' in u]
assert len(models)==150,len(models)
def inspect(url):
    path=urlsplit(url).path
    tree=page(path)
    assert tree.xpath('//link[@rel="canonical"]/@href')==[url]
    assert len(tree.xpath('//link[@hreflang]'))==4
    assert len(tree.xpath('//h1'))==1
    assert tree.xpath('//a[starts-with(@href,"/details/") or contains(@href,"/details/")]')
    assert any('noindex' in s for s in tree.xpath('//meta[@name="robots"]/@content'))
    return tree.xpath('//h1')[0].text_content()
with ThreadPoolExecutor(3) as pool:
    assert len(set(pool.map(inspect,models)))==150
assert page('/search?make=Toyota&model=RAV4').xpath('//link[@rel="canonical"]/@href')==['https://auto1.ge/models/toyota/rav4']
assert not page('/search?make=Toyota&model=RAV4&yearMin=2020').xpath('//link[@rel="canonical"]')
assert not page('/saved').xpath('//link[@rel="canonical"]')
assert get('/api/v1/browser-alerts').json()['enabled'] is False
assert get('/api/v1/discovery',params={'search':'/search?q=abcdef'}).status_code==400
assert len(get('/api/v1/discovery',params={'search':'/search?make=Toyota&model=RAV4'}).json())==4
print('150 model URLs, alternate languages, metadata, filter exclusions, saved privacy, alerts off and matching passed')
