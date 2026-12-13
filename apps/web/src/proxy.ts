import {NextRequest,NextResponse} from 'next/server';
import {localeRoute} from './lib/locale';
import {isIndexableHost} from './lib/seo';
import {legacyDestination} from './lib/legacyUrls';
// Only this explicit URL parameter activates preview. Spoofed incoming headers are discarded.
export function proxy(request:NextRequest){
 const headers=new Headers(request.headers);headers.delete('x-auto1-preview');headers.delete('x-auto1-locale');headers.delete('x-auto1-path');
 const route=localeRoute(request.nextUrl.pathname);
 headers.set('x-auto1-locale',route.locale);headers.set('x-auto1-path',request.nextUrl.pathname);
 const token=request.nextUrl.searchParams.get('_preview');
 if(token&&/^[a-f0-9]{64}$/.test(token))headers.set('x-auto1-preview',token);
 const target=request.nextUrl.clone();
 const georgianAlias=target.pathname==='/ka'||target.pathname.startsWith('/ka/');
 if(georgianAlias)target.pathname=route.path;
 const legacy=request.method==='GET'||request.method==='HEAD' ? legacyDestination(target.pathname,target.searchParams) : null;
 const response=legacy ? NextResponse.redirect(new URL(legacy,target.origin),308)
   : georgianAlias ? NextResponse.redirect(target,308) : NextResponse.next({request:{headers}});
 if(token || !isIndexableHost(request.headers.get('host')))response.headers.set('X-Robots-Tag','noindex, nofollow');
 if(token){response.headers.set('Cache-Control','private, no-store');response.headers.set('Referrer-Policy','no-referrer');}
 return response;
}
export const config={matcher:['/((?!api/|_next/|assets/|favicon.ico).*)']};
