import {clearOwnerCookie} from '../../../lib/owner-auth';

export async function POST(request:Request){
  const url=new URL(request.url);
  if(request.headers.get('origin')!==url.origin)return new Response('Same-origin form required.',{status:403});
  return new Response(null,{status:303,headers:{Location:'/login','Set-Cookie':clearOwnerCookie,'Cache-Control':'no-store'}});
}
