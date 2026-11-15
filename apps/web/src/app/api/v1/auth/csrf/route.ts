import { enquiryProxy } from "../../../../../lib/enquiryProxy";
export const dynamic="force-dynamic";
export async function GET(request:Request){return enquiryProxy(request,"/api/v1/auth/csrf");}
