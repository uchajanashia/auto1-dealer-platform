import {enquiryProxy} from "../../../../lib/enquiryProxy";
export async function GET(request:Request){return enquiryProxy(request,"/api/v1/site-statistics");}
