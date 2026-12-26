"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Bell, Box, Check, ChevronDown, Clock3, ImagePlus, LogOut, MapPin, MessageCircle, Plus, Search, Send, Settings, Trash2, UserRound, Users, X } from "lucide-react";
import { DEMO_USERS, REMINDER_OPTIONS, type DemoUserId } from "@/lib/constants";

type User = (typeof DEMO_USERS)[number];
type Item = {
  id:number; owner_id:string; owner_name:string; name:string; category:string; location:string|null; description:string|null;
  image_path:string|null; borrower_id:string|null; borrower_name:string|null; checked_out_at:string|null; due_at:string|null; created_at:string;
};
type Notification = { id:number; type:string; message:string; item_id:number|null; request_id:number|null; read_at:string|null; created_at:string };
type Request = { id:number; item_id:number; requester_id:string; requester_name:string; item_name:string; owner_id:string; status:string; due_at:string|null };
type Category = { name:string; item_count:number };
type ItemComment = { id:number; item_id:number; author_id:string; author_name:string; body:string; kind:"comment"|"return"; created_at:string };

const cx = (...classes:(string|false|undefined)[]) => classes.filter(Boolean).join(" ");

function dueLabel(item:Item) {
  if (!item.due_at) return null;
  const due = new Date(item.due_at);
  const overdue = due.getTime() < Date.now();
  return { text:`${overdue?"Overdue":"Due"} ${due.toLocaleDateString([], {month:"short",day:"numeric"})}`, overdue };
}

export default function Home() {
  const [user,setUser] = useState<User|null>(null);
  const [authLoading,setAuthLoading] = useState(true);
  const [items,setItems] = useState<Item[]>([]);
  const [notifications,setNotifications] = useState<Notification[]>([]);
  const [requests,setRequests] = useState<Request[]>([]);
  const [categories,setCategories] = useState<Category[]>([]);
  const [view,setView] = useState<"browse"|"mine"|"borrowed"|"settings">("browse");
  const [query,setQuery] = useState("");
  const [category,setCategory] = useState("");
  const [availability,setAvailability] = useState("");
  const [location,setLocation] = useState("");
  const [sort,setSort] = useState("recent");
  const [panel,setPanel] = useState<"notifications"|"requests"|null>(null);
  const [selected,setSelected] = useState<Item|null>(null);
  const [editing,setEditing] = useState<Item|null|"new"|null>(null);
  const [loading,setLoading] = useState(false);
  const [toast,setToast] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({search:query,category,availability,location,sort});
      if (view === "mine" && user) params.set("mine","1");
      if (view === "borrowed") params.set("borrowed","1");
      const [itemRes,noticeRes,requestRes,categoryRes] = await Promise.all([
        fetch(`/api/inventory?${params}`),
        fetch("/api/notifications"),
        fetch("/api/requests"),
        fetch("/api/categories"),
      ]);
      if (itemRes.ok) setItems(((await itemRes.json()) as {items:Item[]}).items);
      if (noticeRes.ok) {
        const data = await noticeRes.json() as {notifications:Notification[]};
        setNotifications(data.notifications);
      }
      if (requestRes.ok) setRequests(((await requestRes.json()) as {requests:Request[]}).requests);
      if (categoryRes.ok) setCategories(((await categoryRes.json()) as {categories:Category[]}).categories);
    } finally { setLoading(false); }
  },[query,category,availability,location,sort,view,user]);

  useEffect(() => {
    fetch("/api/auth/me").then(r=>r.json()).then(data=>setUser(data.user)).finally(()=>setAuthLoading(false));
  },[]);
  useEffect(() => { if(user) refresh(); },[user,refresh]);

  async function login(userId:DemoUserId) {
    const res = await fetch("/api/auth/login",{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({userId})});
    if(res.ok) setUser(((await res.json()) as {user:User}).user);
  }
  async function logout() {
    await fetch("/api/auth/logout",{method:"POST"});
    setUser(null); setView("browse"); setPanel(null); setSelected(null);
  }
  async function action(itemId:number,action:string,extra:Record<string,string>={}) {
    const res=await fetch(`/api/inventory/${itemId}/checkout`,{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({action,...extra})});
    const data=await res.json();
    if(!res.ok){ setToast(data.error||"Something went wrong"); return; }
    setToast(action==="request"?"Request sent":action==="return"?"Item marked available":"Checkout updated");
    setSelected(null);
    refresh();
  }
  async function review(requestId:number,action:"approve"|"decline",reminder="") {
    const res=await fetch(`/api/requests/${requestId}`,{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({action,reminder})});
    const data=await res.json();
    if(!res.ok){ setToast(data.error||"Could not review request"); return; }
    setToast(action==="approve"?"Request approved":"Request declined");
    refresh();
  }
  async function markRead(id?:number,all=false) {
    await fetch("/api/notifications",{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify(all?{all:true}:{id})});
    refresh();
  }
  async function openNotification(notification:Notification) {
    if (!notification.read_at) {
      await fetch("/api/notifications",{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({id:notification.id})});
    }
    setPanel(null);
    if (notification.type === "checkout_request") {
      setPanel("requests");
      await refresh();
      return;
    }
    if (notification.item_id !== null) {
      const response = await fetch("/api/inventory?sort=recent");
      if (response.ok) {
        const data = await response.json() as {items:Item[]};
        const item = data.items.find((candidate) => candidate.id === notification.item_id);
        if (item) {
          setSelected(item);
          refresh();
          return;
        }
      }
    }
    setToast("This activity is no longer available.");
    refresh();
  }

  const unread = notifications.filter(n=>!n.read_at).length;
  const pendingOwned = requests.filter(r=>r.owner_id===user?.id);

  if(authLoading) return <main className="grid min-h-screen place-items-center"><div className="h-8 w-8 rounded-full border-2 border-[#aab2a4] border-t-[#355342] animate-spin"/></main>;

  if(!user) return (
    <main className="grid min-h-screen place-items-center px-6 py-10">
      <section className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center gap-3 text-lg font-semibold"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#355342] text-white"><Box size={19}/></span>Home Inventory</div>
        <div className="w-full rounded-[28px] border border-[#dfdfd4] bg-white p-6 shadow-[0_20px_60px_rgba(44,62,49,.08)] sm:p-9">
          <h1 className="text-2xl font-semibold">Login Demo</h1>
          <p className="mt-2 text-sm text-[#718073]">Choose a profile to continue.</p>
          <div className="mt-7 grid gap-3">
            {DEMO_USERS.map(profile=>(
              <button key={profile.id} onClick={()=>login(profile.id)} className="group flex items-center gap-4 rounded-2xl border border-[#e2e3da] p-4 text-left transition hover:border-[#99a69c] hover:bg-[#fafbf7]">
                <span className="grid h-12 w-12 place-items-center rounded-full bg-[#e7ebe3] text-lg font-semibold text-[#355342]">{profile.initials}</span>
                <span className="font-semibold">{profile.name}</span>
                <span className="ml-auto text-[#879087] transition group-hover:translate-x-1">→</span>
              </button>
            ))}
          </div>
          <p className="mt-7 rounded-xl bg-[#f3f1e8] px-4 py-3 text-xs leading-5 text-[#6b7067]"><strong>Demo only:</strong> not production authentication. This profile switcher must not be used for a private inventory until Authentik or equivalent authentication is configured.</p>
        </div>
      </section>
    </main>
  );

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#e3e3d9] bg-[#f7f5ef]/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1180px] items-center px-5 sm:px-8">
          <button onClick={()=>setView("browse")} className="flex items-center gap-2.5 font-semibold" aria-label="Browse inventory"><span className="grid h-9 w-9 place-items-center rounded-xl bg-[#355342] text-white"><Box size={18}/></span><span className="hidden sm:inline">Home Inventory</span></button>
          <nav className="ml-8 hidden items-center gap-1 sm:flex" aria-label="Primary">
              <button onClick={()=>setView("browse")} className={cx("rounded-lg px-3 py-2 text-sm",view==="browse"?"bg-[#e8ebe4] font-semibold":"text-[#687268]")}>Browse</button>
              <button onClick={()=>setView("mine")} className={cx("rounded-lg px-3 py-2 text-sm",view==="mine"?"bg-[#e8ebe4] font-semibold":"text-[#687268]")}>My inventory</button>
              <button onClick={()=>setView("borrowed")} className={cx("whitespace-nowrap rounded-lg px-3 py-2 text-sm",view==="borrowed"?"bg-[#e8ebe4] font-semibold":"text-[#687268]")}>Things I&apos;m checking out</button>
              <button onClick={()=>setView("settings")} className={cx("flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm",view==="settings"?"bg-[#e8ebe4] font-semibold":"text-[#687268]")}><Settings size={15}/>Settings</button>
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <button onClick={()=>setPanel(panel==="notifications"?null:"notifications")} className="relative grid h-10 w-10 place-items-center rounded-full text-[#59635a]" aria-label={`${unread} unread notifications`}>
              <Bell size={19}/>{unread>0&&<span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-[#a85e45] px-1 text-[9px] font-bold text-white">{unread}</span>}
            </button>
            <button onClick={()=>setPanel(panel==="requests"?null:"requests")} className="relative hidden h-10 px-2 text-[#59635a] sm:block" aria-label="Checkout requests"><Users size={19}/>{pendingOwned.length>0&&<span className="absolute right-0 top-1 h-2 w-2 rounded-full bg-[#a85e45]"/>}</button>
            <div className="ml-1 flex items-center gap-2 border-l border-[#dedfd6] pl-3">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-[#dfe6dc] text-xs font-bold text-[#355342]">{user.initials}</span>
              <button onClick={logout} className="grid h-8 w-8 place-items-center rounded-full text-[#7b827a]" aria-label="Sign out"><LogOut size={16}/></button>
            </div>
          </div>
        </div>
        <nav className="flex overflow-x-auto border-t border-[#ebece4] px-3 sm:hidden" aria-label="Mobile primary"><button onClick={()=>setView("browse")} className={cx("shrink-0 px-3 py-3 text-sm",view==="browse"&&"border-b-2 border-[#355342] font-semibold")}>Browse</button><button onClick={()=>setView("mine")} className={cx("shrink-0 px-3 py-3 text-sm",view==="mine"&&"border-b-2 border-[#355342] font-semibold")}>My inventory</button><button onClick={()=>setView("borrowed")} className={cx("shrink-0 whitespace-nowrap px-3 py-3 text-sm",view==="borrowed"&&"border-b-2 border-[#355342] font-semibold")}>Things I&apos;m checking out</button><button onClick={()=>setView("settings")} className={cx("flex shrink-0 items-center gap-1 px-3 py-3 text-sm",view==="settings"&&"border-b-2 border-[#355342] font-semibold")}><Settings size={14}/>Settings</button></nav>
      </header>

      <main className="mx-auto max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-sm text-[#7a8178]">{view==="mine"?`Signed in as ${user.name}`:view==="settings"?"Shared household preferences":view==="borrowed"?`Checked out to ${user.name}`:"Shared household collection"}</p><h1 className="mt-1 text-3xl font-semibold tracking-[-.03em]">{view==="mine"?"My inventory":view==="settings"?"Settings":view==="borrowed"?"Things I’m checking out":"Browse inventory"}</h1></div>
          {view==="mine"&&<button onClick={()=>setEditing("new")} className="flex h-11 items-center gap-2 rounded-xl bg-[#355342] px-4 text-sm font-semibold text-white shadow-sm"><Plus size={17}/>Add item</button>}
        </div>

        {view==="settings" ? <CategorySettings categories={categories} onChanged={()=>{setCategory("");refresh();}}/> : <>
        <section className="mb-6 rounded-2xl border border-[#e1e2d7] bg-white p-3">
          <div className="grid gap-2 md:grid-cols-[1fr_170px_170px_170px]">
            <label className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#92998f]" size={18}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search name, place, or owner" className="h-11 w-full rounded-xl border border-transparent bg-[#f5f5ef] pl-10 pr-3 text-sm outline-none focus:border-[#adb8ac]"/></label>
            <Select value={category} onChange={setCategory} label="Category" options={categories.map(v=>({value:v.name,label:v.name}))}/>
            <Select value={availability} onChange={setAvailability} label="Availability" options={[{value:"available",label:"Available"},{value:"checked-out",label:"Checked out"}]}/>
            <Select value={sort} onChange={setSort} label="Sort" options={[{value:"name",label:"Item name"},{value:"category",label:"Category"},{value:"owner",label:"Owner"},{value:"recent",label:"Recently added"}]}/>
          </div>
          {location&&<button onClick={()=>setLocation("")} className="mt-2 rounded-full bg-[#edf0e9] px-3 py-1 text-xs">Location: {location} <X className="inline" size={12}/></button>}
        </section>

        {loading?<div className="grid min-h-64 place-items-center"><div className="h-7 w-7 animate-spin rounded-full border-2 border-[#bdc5ba] border-t-[#355342]"/></div>:items.length===0?
          <div className="grid min-h-72 place-items-center rounded-2xl border border-dashed border-[#d7d9cf] text-center"><div><Box className="mx-auto text-[#9ca69c]" size={30}/><h2 className="mt-3 font-semibold">No items found</h2><p className="mt-1 text-sm text-[#7a8178]">Try clearing a search or filter.</p></div></div>:
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map(item=><ItemCard key={item.id} item={item} onOpen={()=>setSelected(item)} onEdit={()=>setEditing(item)} mine={view==="mine"} />)}
          </div>}
        </>}
      </main>

      {toast&&<button onClick={()=>setToast("")} className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full bg-[#26372d] px-4 py-3 text-sm text-white shadow-xl"><Check size={16}/>{toast}</button>}
      {panel&&<SidePanel title={panel==="notifications"?"Activity":"Checkout requests"} onClose={()=>setPanel(null)}>
        {panel==="notifications" ? <>
          {notifications.length>0&&<button onClick={()=>markRead(undefined,true)} className="mb-3 text-sm font-semibold text-[#4e6857]">Mark all as read</button>}
          {notifications.length===0?<p className="text-sm text-[#7a8178]">No activity yet.</p>:notifications.map(n=><button key={n.id} onClick={()=>openNotification(n)} className={cx("mb-2 w-full rounded-xl border p-3 text-left transition hover:border-[#99a69c] hover:bg-[#fafbf7]",n.read_at?"border-[#ecece5]":"border-[#bfc8bb] bg-[#f4f7f1]")}><p className="text-sm">{n.message}</p><p className="mt-1 text-xs text-[#899087]">{new Date(n.created_at).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</p><span className="mt-2 block text-xs font-semibold text-[#4e6857]">{n.type==="checkout_request"?"Review request":"View item"} →</span></button>)}
        </>:<>
          {requests.filter(r=>r.owner_id===user.id||r.requester_id===user.id).length===0?<p className="text-sm text-[#7a8178]">No checkout requests.</p>:requests.filter(r=>r.owner_id===user.id||r.requester_id===user.id).map(r=><div key={r.id} className="mb-3 rounded-xl border border-[#e3e4da] p-3"><p className="text-sm"><strong>{r.requester_name}</strong> requested <strong>{r.item_name}</strong></p>{r.owner_id===user.id&&<div className="mt-3 flex gap-2"><button onClick={()=>review(r.id,"approve")} className="rounded-lg bg-[#355342] px-3 py-2 text-xs font-semibold text-white">Approve</button><button onClick={()=>review(r.id,"decline")} className="rounded-lg border border-[#d8dacd] px-3 py-2 text-xs font-semibold">Decline</button></div>}</div>)}
        </>}
      </SidePanel>}
      {selected&&<ItemModal item={selected} user={user} onClose={()=>setSelected(null)} onAction={(actionName,extra)=>action(selected.id,actionName,extra)} />}
      {editing&&<ItemEditor item={editing==="new"?null:editing} categories={categories.map(c=>c.name)} onClose={()=>setEditing(null)} onSaved={()=>{setEditing(null);refresh();}} />}
    </div>
  );
}

function Select({value,onChange,label,options}:{value:string;onChange:(v:string)=>void;label:string;options:{value:string;label:string}[]}) {
  return <label className="relative"><span className="sr-only">{label}</span><select value={value} onChange={e=>onChange(e.target.value)} className="h-11 w-full appearance-none rounded-xl border border-transparent bg-[#f5f5ef] px-3 pr-8 text-sm outline-none focus:border-[#adb8ac]"><option value="">{label}</option>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#92998f]" size={15}/></label>
}

function ItemCard({item,onOpen,onEdit,mine}:{item:Item;onOpen:()=>void;onEdit:()=>void;mine:boolean}) {
  const due=dueLabel(item);
  return <article className="group overflow-hidden rounded-2xl border border-[#e1e2d7] bg-white transition hover:-translate-y-0.5 hover:shadow-[0_12px_28px_rgba(49,67,53,.08)]">
    <button onClick={onOpen} className="block w-full text-left">
      <div className="relative h-44 bg-[#edece4]">{item.image_path?<img src={item.image_path} alt="" className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center text-[#bdc2b5]"><Box size={42} strokeWidth={1.3}/></div>}<span className={cx("absolute left-3 top-3 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm",item.borrower_id?"bg-[#eaded2] text-[#80553f]":"bg-[#edf3e9] text-[#45604d]")}>{item.borrower_id?"Checked out":"Available"}</span></div>
      <div className="p-4"><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#899087]">{item.category}</p><h2 className="mt-1.5 text-lg font-semibold">{item.name}</h2><div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm text-[#697169]">{item.location&&<span className="flex items-center gap-1.5"><MapPin size={14}/>{item.location}</span>}<span className="flex items-center gap-1.5"><UserRound size={14}/>{item.owner_name}</span></div>{item.borrower_id&&<p className="mt-3 flex items-center gap-1.5 text-sm text-[#80553f]"><Clock3 size={14}/>With {item.borrower_name}{due&&<span className={cx("ml-1",due.overdue?"font-semibold text-[#a34d3a]":"")}>· {due.text}</span>}</p>}</div>
    </button>
    {mine&&<button onClick={onEdit} className="mx-4 mb-4 rounded-lg border border-[#dedfd5] px-3 py-2 text-xs font-semibold">Edit item</button>}
  </article>
}

function SidePanel({title,onClose,children}:{title:string;onClose:()=>void;children:React.ReactNode}) {
  return <><button aria-label="Close panel" onClick={onClose} className="fixed inset-0 z-40 bg-[#26372d]/20"/><aside className="fixed right-0 top-0 z-50 h-full w-full max-w-md overflow-y-auto bg-[#fbfaf6] p-5 shadow-2xl"><div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-semibold">{title}</h2><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-[#efefe7]" aria-label="Close"><X size={18}/></button></div>{children}</aside></>
}

function ItemModal({item,user,onClose,onAction}:{item:Item;user:User;onClose:()=>void;onAction:(action:string,extra?:Record<string,string>)=>void}) {
  const [reminder,setReminder]=useState("");
  const [borrower,setBorrower]=useState<DemoUserId>(user.id);
  const [comments,setComments]=useState<ItemComment[]>([]);
  const [commentText,setCommentText]=useState("");
  const [commentError,setCommentError]=useState("");
  const [postingComment,setPostingComment]=useState(false);
  const due=dueLabel(item);

  useEffect(()=>{
    let active=true;
    fetch(`/api/inventory/${item.id}/comments`)
      .then(async response=>{
        const data=await response.json();
        if(!response.ok) throw new Error(data.error||"Could not load comments");
        if(active) setComments(data.comments as ItemComment[]);
      })
      .catch(error=>{if(active)setCommentError(error instanceof Error?error.message:"Could not load comments");});
    return ()=>{active=false;};
  },[item.id]);

  async function postComment() {
    setPostingComment(true);
    setCommentError("");
    try {
      const response=await fetch(`/api/inventory/${item.id}/comments`,{
        method:"POST",
        headers:{"Content-Type":"application/json"},
        body:JSON.stringify({body:commentText}),
      });
      const data=await response.json();
      if(!response.ok) throw new Error(data.error||"Could not post comment");
      setComments(current=>[...current,data.comment as ItemComment]);
      setCommentText("");
    } catch(error) {
      setCommentError(error instanceof Error?error.message:"Could not post comment");
    } finally {
      setPostingComment(false);
    }
  }

  function performItemAction(actionName:string,extra:Record<string,string>={}) {
    if(actionName==="return"&&commentText.trim()) {
      onAction(actionName,{...extra,comment:commentText.trim()});
      return;
    }
    onAction(actionName,extra);
  }

  return <><button onClick={onClose} aria-label="Close item details" className="fixed inset-0 z-40 bg-[#26372d]/35"/><section role="dialog" aria-modal="true" className="fixed inset-x-4 top-1/2 z-50 max-h-[88vh] max-w-2xl -translate-y-1/2 overflow-y-auto rounded-[24px] bg-[#fbfaf6] shadow-2xl sm:left-1/2 sm:w-full sm:-translate-x-1/2">
    <div className="flex items-start justify-between p-5"><div><p className="text-xs font-semibold uppercase tracking-[.12em] text-[#899087]">{item.category}</p><h2 className="mt-1 text-2xl font-semibold">{item.name}</h2></div><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-[#efefe7]" aria-label="Close"><X size={18}/></button></div>
    <div className="grid sm:grid-cols-[220px_1fr]"><div className="mx-5 mb-5 h-52 overflow-hidden rounded-2xl bg-[#edece4] sm:mx-0 sm:ml-5">{item.image_path?<img src={item.image_path} alt="" className="h-full w-full object-cover"/>:<div className="grid h-full place-items-center text-[#bdc2b5]"><Box size={46} strokeWidth={1.2}/></div>}</div><div className="px-5 pb-5 text-sm"><div className="grid gap-3"><p><strong>Owner</strong><br/><span className="text-[#697169]">{item.owner_name}</span></p>{item.location&&<p><strong>Location</strong><br/><span className="text-[#697169]">{item.location}</span></p>}<p><strong>Status</strong><br/><span className="text-[#697169]">{item.borrower_id?`Checked out to ${item.borrower_name}${due?` · ${due.text}`:""}`:"Available"}</span></p>{item.description&&<p><strong>Description</strong><br/><span className="text-[#697169]">{item.description}</span></p>}</div></div></div>
    <div className="border-t border-[#e6e7dd] p-5">
      {item.owner_id===user.id?<OwnerActions item={item} reminder={reminder} setReminder={setReminder} borrower={borrower} setBorrower={setBorrower} onAction={performItemAction}/>:<BorrowerActions item={item} user={user} reminder={reminder} setReminder={setReminder} onAction={performItemAction}/>}
    </div>
    <div className="border-t border-[#e6e7dd] p-5">
      <h3 className="flex items-center gap-2 font-semibold"><MessageCircle size={17}/>Questions &amp; comments</h3>
      <p className="mt-1 text-xs leading-5 text-[#81887e]">Comments are shared with everyone. Leave a note here, or attach it to the item when you return it.</p>
      <label className="mt-3 block"><span className="sr-only">Write a comment or return note</span><textarea value={commentText} onChange={event=>setCommentText(event.target.value)} maxLength={1000} rows={3} placeholder="Ask a question or leave a note…" className="w-full resize-y rounded-xl border border-[#dedfd5] bg-white px-3 py-2 text-sm outline-none focus:border-[#adb8ac]"/></label>
      <div className="mt-2 flex items-center justify-between gap-3"><span className="text-xs text-[#81887e]">{commentText.length}/1000</span><button onClick={postComment} disabled={postingComment||!commentText.trim()} className="flex h-9 items-center gap-2 rounded-lg bg-[#355342] px-3 text-sm font-semibold text-white disabled:opacity-50"><Send size={14}/>Post comment</button></div>
      {commentError&&<p role="alert" className="mt-3 rounded-lg bg-[#f6e7df] px-3 py-2 text-sm text-[#8a4d3b]">{commentError}</p>}
      <div className="mt-4 space-y-3">
        {comments.map(comment=><article key={comment.id} className="rounded-xl bg-white px-3 py-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><strong className="text-sm">{comment.author_name}</strong>{comment.kind==="return"&&<span className="rounded-full bg-[#edf0e9] px-2 py-0.5 text-[10px] font-semibold text-[#4e6857]">Return note</span>}<time className="ml-auto text-xs text-[#899087]">{new Date(comment.created_at).toLocaleString([], {month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})}</time></div>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[#505a51]">{comment.body}</p>
        </article>)}
        {comments.length===0&&!commentError&&<p className="py-2 text-sm text-[#81887e]">No comments yet.</p>}
      </div>
    </div>
  </section></>
}

function ReminderSelect({value,onChange}:{value:string;onChange:(v:string)=>void}) {
  return <label className="block text-xs font-semibold text-[#697169]">Return reminder<select value={value} onChange={e=>onChange(e.target.value)} className="mt-1 h-10 w-full rounded-lg border border-[#dedfd5] bg-white px-2 font-normal"><option value="">No reminder</option>{REMINDER_OPTIONS.slice(1).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
}

function BorrowerActions({item,user,reminder,setReminder,onAction}:{item:Item;user:User;reminder:string;setReminder:(v:string)=>void;onAction:(action:string,extra?:Record<string,string>)=>void}) {
  return <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
    <div>
      {item.borrower_id===null&&<><p className="mb-2 text-sm text-[#697169]">Request this item from {item.owner_name}, or explicitly force-check it out now.</p><button onClick={()=>onAction("request",{reminder})} className="h-10 rounded-lg bg-[#355342] px-4 text-sm font-semibold text-white">Request checkout</button></>}
      {item.borrower_id!==null&&<p className="text-sm text-[#697169]">Force checkout will replace the current checkout intentionally.</p>}
      <button onClick={()=>onAction("force",{reminder})} className="mt-2 block text-sm font-semibold text-[#80553f] underline">Force checkout to me</button>
      {item.borrower_id===user.id&&<button onClick={()=>onAction("return")} className="mt-3 rounded-lg border border-[#d8dacd] px-3 py-2 text-sm font-semibold">Return item</button>}
    </div>
    <ReminderSelect value={reminder} onChange={setReminder}/>
  </div>
}

function OwnerActions({item,reminder,setReminder,borrower,setBorrower,onAction}:{item:Item;reminder:string;setReminder:(v:string)=>void;borrower:DemoUserId;setBorrower:(v:DemoUserId)=>void;onAction:(action:string,extra?:Record<string,string>)=>void}) {
  return <div className="grid gap-3 sm:grid-cols-[180px_180px_1fr]"><label className="text-xs font-semibold text-[#697169]">Assign to<select value={borrower} onChange={e=>setBorrower(e.target.value as DemoUserId)} className="mt-1 h-10 w-full rounded-lg border border-[#dedfd5] bg-white px-2 font-normal">{DEMO_USERS.map(profile=><option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></label><ReminderSelect value={reminder} onChange={setReminder}/><div className="flex items-end gap-2"><button onClick={()=>onAction("assign",{borrowerId:borrower,reminder})} className="h-10 rounded-lg bg-[#355342] px-3 text-sm font-semibold text-white">Assign</button>{item.borrower_id&&<button onClick={()=>onAction("return")} className="h-10 rounded-lg border border-[#d8dacd] px-3 text-sm font-semibold">Mark available</button>}</div></div>
}

function CategorySettings({categories,onChanged}:{categories:Category[];onChanged:()=>void}) {
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function addCategory(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response=await fetch("/api/categories",{method:"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({name})});
    const data=await response.json();
    if(!response.ok) {
      setError(data.error||"Could not add category");
      setBusy(false);
      return;
    }
    setName("");
    setBusy(false);
    onChanged();
  }

  async function deleteCategory(category:string) {
    setBusy(true);
    setError("");
    const response=await fetch("/api/categories",{method:"DELETE",headers:{ "Content-Type":"application/json"},body:JSON.stringify({name:category})});
    const data=await response.json();
    if(!response.ok) {
      setError(data.error||"Could not delete category");
      setBusy(false);
      return;
    }
    setBusy(false);
    onChanged();
  }

  return <section className="max-w-3xl rounded-2xl border border-[#e1e2d7] bg-white p-5 sm:p-7">
    <div className="mb-5">
      <h2 className="text-lg font-semibold">Household categories</h2>
      <p className="mt-1 text-sm leading-6 text-[#70786f]">Changes apply to everyone. Categories with items assigned must be cleared before they can be deleted.</p>
    </div>
    <form onSubmit={addCategory} className="mb-6 flex flex-col gap-2 sm:flex-row">
      <label className="sr-only" htmlFor="new-category">New category name</label>
      <input id="new-category" value={name} onChange={event=>setName(event.target.value)} maxLength={40} placeholder="New category name" className="h-11 min-w-0 flex-1 rounded-xl border border-[#dedfd5] bg-[#fafaf6] px-3 text-sm outline-none focus:border-[#adb8ac]"/>
      <button disabled={busy||!name.trim()} className="flex h-11 items-center justify-center gap-2 rounded-xl bg-[#355342] px-4 text-sm font-semibold text-white disabled:opacity-50"><Plus size={16}/>Add category</button>
    </form>
    {error&&<p role="alert" className="mb-4 rounded-lg bg-[#f6e7df] px-3 py-2 text-sm text-[#8a4d3b]">{error}</p>}
    <ul className="divide-y divide-[#ecece5]">
      {categories.map(category=><li key={category.name} className="flex items-center gap-3 py-3">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#edf0e9] text-[#58705c]"><Box size={17}/></span>
        <span className="min-w-0 flex-1"><strong className="block text-sm">{category.name}</strong><span className="text-xs text-[#81887e]">{category.item_count} {category.item_count===1?"item":"items"}</span></span>
        <button disabled={busy||category.item_count>0} onClick={()=>deleteCategory(category.name)} title={category.item_count>0?"Reassign items before deleting this category":"Delete category"} aria-label={`Delete ${category.name}`} className="rounded-lg px-3 py-2 text-sm font-semibold text-[#9a5644] hover:bg-[#f9efeb] disabled:cursor-not-allowed disabled:opacity-35"><Trash2 size={16}/></button>
      </li>)}
      {categories.length===0&&<li className="py-5 text-center text-sm text-[#81887e]">No categories yet. Add one above.</li>}
    </ul>
  </section>
}

function ItemEditor({item,categories,onClose,onSaved}:{item:Item|null;categories:string[];onClose:()=>void;onSaved:()=>void}) {
  const [name,setName]=useState(item?.name||"");
  const [category,setCategory]=useState(item?.category||categories[0]||"");
  const [location,setLocation]=useState(item?.location||"");
  const [description,setDescription]=useState(item?.description||"");
  const [imagePath,setImagePath]=useState(item?.image_path||"");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function upload(file:File) {
    setBusy(true); setError("");
    const form=new FormData(); form.set("file",file);
    const res=await fetch("/api/uploads",{method:"POST",body:form});
    const data=await res.json();
    if(!res.ok) setError(data.error||"Upload failed"); else setImagePath(data.imagePath);
    setBusy(false);
  }
  async function save() {
    setBusy(true); setError("");
    const res=await fetch(item?`/api/inventory/${item.id}`:"/api/inventory",{method:item?"PUT":"POST",headers:{ "Content-Type":"application/json"},body:JSON.stringify({name,category,location,description,imagePath})});
    const data=await res.json();
    if(!res.ok){setError(data.error||"Could not save item");setBusy(false);return;}
    onSaved();
  }
  async function remove() {
    if(!item || !window.confirm("Remove this item? Related pending requests will also be removed.")) return;
    setBusy(true);
    const res=await fetch(`/api/inventory/${item.id}`,{method:"DELETE"});
    const data=await res.json();
    if(!res.ok){setError(data.error||"Could not remove item");setBusy(false);return;}
    onSaved();
  }

  return <><button onClick={onClose} aria-label="Close editor" className="fixed inset-0 z-40 bg-[#26372d]/35"/><section role="dialog" aria-modal="true" className="fixed inset-x-4 top-1/2 z-50 max-h-[90vh] max-w-xl -translate-y-1/2 overflow-y-auto rounded-[24px] bg-[#fbfaf6] p-5 shadow-2xl sm:left-1/2 sm:w-full sm:-translate-x-1/2">
    <div className="mb-5 flex items-center justify-between"><h2 className="text-xl font-semibold">{item?"Edit item":"Add item"}</h2><button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full bg-[#efefe7]" aria-label="Close"><X size={18}/></button></div>
    <div className="grid gap-4">
      <label className="text-sm font-semibold">Item name *<input value={name} onChange={e=>setName(e.target.value)} maxLength={120} required className="mt-1 h-11 w-full rounded-lg border border-[#dcdecf] bg-white px-3 font-normal"/></label>
      <label className="text-sm font-semibold">Category *<select value={category} onChange={e=>setCategory(e.target.value)} required className="mt-1 h-11 w-full rounded-lg border border-[#dcdecf] bg-white px-3 font-normal"><option value="" disabled>Select a category</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="text-sm font-semibold">Location<input value={location} onChange={e=>setLocation(e.target.value)} maxLength={120} className="mt-1 h-11 w-full rounded-lg border border-[#dcdecf] bg-white px-3 font-normal"/></label>
      <label className="text-sm font-semibold">Description<textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={2000} rows={3} className="mt-1 w-full resize-y rounded-lg border border-[#dcdecf] bg-white px-3 py-2 font-normal"/></label>
      <div><span className="text-sm font-semibold">Image</span><label className="mt-1 flex h-24 cursor-pointer items-center justify-center rounded-xl border border-dashed border-[#cfd2c5] bg-[#f3f3ec] text-sm text-[#697169]">{imagePath?<img src={imagePath} alt="" className="h-full max-w-full rounded-lg object-cover"/>:<><ImagePlus size={18} className="mr-2"/>Upload JPEG, PNG, WebP, or GIF</>}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={e=>e.target.files?.[0]&&upload(e.target.files[0])} className="sr-only"/></label><p className="mt-1 text-xs text-[#899087]">Maximum 5 MB. Stored locally in the app data directory.</p></div>
      {error&&<p role="alert" className="rounded-lg bg-[#f6e7df] px-3 py-2 text-sm text-[#8a4d3b]">{error}</p>}
      <div className="flex items-center gap-2 border-t border-[#e6e7dd] pt-4"><button onClick={save} disabled={busy||name.trim().length===0} className="h-11 rounded-lg bg-[#355342] px-5 text-sm font-semibold text-white disabled:opacity-50">{item?"Save changes":"Add item"}</button>{item&&<button onClick={remove} disabled={busy} className="ml-auto flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-[#a34d3a]"><Trash2 size={16}/>Remove</button>}</div>
    </div>
  </section></>
}
