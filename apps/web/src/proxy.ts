import {NextRequest,NextResponse} from 'next/server';
// Only this explicit URL parameter activates preview. Spoofed incoming headers are discarded.
export function proxy(request:NextRequest){
 const headers=new Headers(request.headers);headers.delete('x-auto1-preview');
 const token=request.nextUrl.searchParams.get('_preview');
 if(token&&/^[a-f0-9]{64}$/.test(token))headers.set('x-auto1-preview',token);
 const response=NextResponse.next({request:{headers}});
 if(token){response.headers.set('Cache-Control','private, no-store');response.headers.set('X-Robots-Tag','noindex, nofollow');response.headers.set('Referrer-Policy','no-referrer');}
 return response;
}
export const config={matcher:['/((?!api/|_next/|assets/|favicon.ico).*)']};
