# Mehfooz ka Karachi demo

**Maqsad** — Citizen ki request se le kar hospital ki tasdeeq aur case band hone tak ek hi incident follow karein. Yeh simulation hai. Sirf farzi maloomat likhein. Workspace se bheji gayi report aap ke configured demo database mein save hogi.

## Panel rehearsal

`frontend` folder mein `npm run rehearsal` chala kar [Panel rehearsal](http://localhost:5174/#rehearsal) kholein. Connected frontend pehle se chal raha ho to us ke Map preview par **Open panel rehearsal** se bhi yahan aa sakte hain. Screen par diye gaye action ko bari bari dabayein. Citizen ki request, Provider A ka busy hona, Provider B ki acceptance, pickup, hospital alert, readiness aur closure sab case **DEMO–001** par dikhte hain. Har safar taqreeban 12 seconds leta hai. **Reset rehearsal** se dobara pehli request par aa jaate hain. Yeh walkthrough browser mein chalta hai aur login ya backend ki zaroorat nahi hoti. Neeche wala connected test alag browser sessions mein REST aur Socket.IO verify karta hai.

## 1. Project chalaein

Agar servers pehle se chal rahe hain to seedha [backend readiness](http://127.0.0.1:3000/ready) check karein. Warna project root se do alag PowerShell terminals mein yeh commands chalaein. Pehli dafa agar dependencies install nahi hain to har folder mein pehle `npm ci` chalaein.

**Terminal 1 — Backend**

```powershell
Set-Location D:\Mehfooz-Safer-Streets-Hackathon\backend
npm run build
npm start
```

**Terminal 2 — Frontend**

```powershell
Set-Location D:\Mehfooz-Safer-Streets-Hackathon\frontend
npm run dev -- --port 5173 --strictPort
```

- [ ] [Backend readiness](http://127.0.0.1:3000/ready) par `{"status":"ready"}` aa raha hai.
- [ ] Agar pehle sirf map dekhna hai to [Map preview](http://localhost:5173/#preview) mein **Ambulance to pickup → Play trip** aur phir **Pickup to hospital → Play trip** chalaein. Preview se koi report save nahi hoti.

## 2. Staff windows tayyar karein

[Local demo accounts](backend/Mehfooz-Demo-Credentials.txt) se staff roles ke email aur password lein. Link ko local editor mein kholein. Har staff session mein neeche wala URL khol kar **Sign in** karein. Ek hi profile ki aam tabs login share karti hain.

| Window | Account | Khulne wala page |
| --- | --- | --- |
| Chrome | Guest, login ki zaroorat nahi | [Citizen](http://localhost:5173/#citizen) — Request an ambulance |
| Edge | Dispatcher, Provider A | [Dispatch](http://localhost:5173/#dispatcher) — Provider offers |
| Chrome Incognito | Hospital | [Hospital](http://localhost:5173/#hospital) — Demo Hospital, Incoming cases |
| Edge InPrivate | Dispatcher, Provider B | [Dispatch](http://localhost:5173/#dispatcher) — doosre provider ke liye tayyar rakhein |

## 3. Citizen ka form

| Field | Yeh value dalein |
| --- | --- |
| Emergency type | Ambulance / medical |
| Landmark or entrance | Demo Building, Gate 2, Karachi — neelay gate ke paas |
| Notes (optional) | TEST 01 — ek farzi patient, attendant gate par hai. |
| Longitude | `67.0400` |
| Latitude | `24.8800` |

Yeh farzi pata hai. **Map pin coordinates se set hota hai.** Table mein diye gaye dono coordinates khud dalein aur **Use my location** skip karein. Google Maps par [pickup pin](https://www.google.com/maps/search/?api=1&query=24.8800%2C67.0400) aur [Demo Hospital ka pin](https://www.google.com/maps/search/?api=1&query=24.8870%2C67.0490) alag se dekh sakte hain. Dono links mein latitude pehle hai.

## 4. Ek hi case ko mukammal karein

1. **Citizen** — **Send report** ek baar dabayein. Poora **Incident ID** aur **Copy private tracking link** se link apne paas save karein. **Searching** aur **Unconfirmed** nazar aane chahiye. Offer milne ke baad jawab dene ke liye aam tor par 45 seconds hain.
2. **Dispatch** — Dono provider windows mein **Provider offers** har 5 seconds baad update hoti hai. Jaldi check karne ke liye **Refresh** dabayein. Incident ID ke aakhri 8 characters milayein aur offer par baqi seconds dekhein. Jis provider ko offer mile us mein **Assigned driver ID** khaali chhor kar **Accept** dabayein. Usi dispatcher se baqi trip chalaein.
3. **Citizen** — Baghair reload ke **Assigned** aur **Assignment · Accepted** check karein. Citizen aur Dispatch ki windows saath rakh lein.
4. **Dispatch** — **Start pickup trip → Start simulation** dabayein. Dono maps par ambulance chalni chahiye. **Last position** taqreeban har do second baad update hogi. Vehicle ke `24.88000, 67.04000` par rukne ka intezar karein. Phir **Confirm pickup** dabayein. Status **Picked up** hona chahiye.
5. **Dispatch** — Neeche **Hospital handoff** mein **Demo Hospital** rehne dein. Is ki ID `30000000-0000-4000-8000-000000000001` hai. **Estimated arrival** mein aaj ka local waqt 10 minute aage ka select karein. **Fictional patient needs** mein `TEST 01 — stretcher at Gate 2` likhein. **Send hospital alert** dabayein. Status **To hospital** hona chahiye.
6. **Hospital** — **Incoming cases** mein wahi chhoti ID, TEST 01 aur arrival time milayein. **Acknowledge → Confirm readiness** dabayein. Dispatch mein **Hospital response** ke neeche **Acknowledged** aur **Readiness Ready** check karein.
7. **Dispatch** — Hospital ke safar ke liye **Start simulation** dobara dabayein. Vehicle ke `24.88700, 67.04900` par rukne par **Arrived at hospital → Close incident** dabayein. Is se ambulance aglay case ke liye available ho jati hai.

**Test ka nateeja**

- [ ] Incident ID ____________________ dono screens par match hui.
- [ ] Citizen ko assignment aur dono safaron ki movement bina reload ke nazar aayi.
- [ ] Hospital ko sahi alert mila aur us ka jawab dispatcher ko nazar aaya.
- [ ] Citizen par **Closed** aur dispatcher par **Incident closed** dikha.

## 5. Provider badalne aur driver ka alag test

Agar pehli hi run mein yeh test karna hai to qadam 2 mein Provider A ka offer **Busy** karein. Provider B mein **Refresh** karein aur usi ID ka offer **Accept** karein. Agar B ko pehle hi offer mila hua hai to seedha B mein accept karein.

Driver ka alag login test karne ke liye B mein **Accept** se pehle Provider B ke driver ka asal Supabase Auth user UUID **Assigned driver ID** mein dalein. **Use scenario driver** local integration test ki fixed ID bharta hai. Hosted account ka UUID alag ho sakta hai. UUID maloom na ho to pehle dispatcher se trip mukammal karein.

Alag browser profile mein [Driver](http://localhost:5173/#driver) se sign in karein. **Open an incident** mein poora incident ID daal kar **Open incident** dabayein. Ab qadam 4, 5 aur 7 Driver se karein. Dispatcher par wohi updates check karein.

## Agar test ruk jaye

| Masla | Kya karein |
| --- | --- |
| Offer expire ho gaya | Citizen ke isi case par **Request or retry dispatch** dabayein. Doosre provider mein **Refresh** karein. Declined ya expired provider ko isi case ka offer dobara nahi milta. |
| No available ambulance | Pehle se accepted test cases mukammal karein. Agar dono providers ke offers isi case par expire ya decline ho chuke hain to tayyari ke baad naya test case banayein. |
| Route unavailable for this leg | Pickup aur vehicle ki position check karein. Saved pickup routes A ke `24.8700, 67.0300`, B ke `24.9210, 67.0810` aur Demo Hospital ke `24.8870, 67.0490` ke qareeb se `24.8800, 67.0400` tak chalte hain. Kisi aur starting point, misal ke taur par beech raaste ruki gaari, ke liye OSRM ki zaroorat ho sakti hai. |
| ETA ya distance Unknown | Saved route mein yeh expected hai. Hospital ke liye manually dala hua arrival time **Incoming cases** mein check karein. |
| Case ki tab band ho gayi | Citizen mein saved URL kholein ya **Open an incident** mein poori ID dalein. Dispatcher mein **Refresh → Open assigned case** se wapas aayein. |
