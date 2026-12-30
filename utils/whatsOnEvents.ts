import type { LocalEvent } from "./whatsOn";

// The events for the What's on preview: real ones, found on public pages on
// 19 December 2026 (venues' own sites and Facebook pages, church pages and
// ticket sites), written in our own words, each with where it came from, and
// ones the organisers have sent to the app since.
// From January 2027 on - nothing for Christmas, since the tab won't be out
// before then.
//
// Kept in the app for the preview only. When What's on goes live the events
// come from the backend, added in Admin, so they can change without an
// app update.

const CHECKED = "2026-12-19";
/** When an organiser sent their details to the app. */
const SENT_IN = "2026-12-30";

const WALTON_EVENTS = "https://waltonhallgardens.co.uk/events/";
const OLDE_BARN_TICKETS = "https://wegottickets.com/location/26816";

export const PREVIEW_EVENTS: LocalEvent[] = [
  // ─── Every week ───────────────────────────────────────────────────────────
  {
    id: "mulberry-tree-quiz",
    title: "Pub quiz",
    type: "quiz",
    when: { kind: "weekly", weekday: 1 },
    venue: "Mulberry Tree",
    address: "Grappenhall Road, WA4 2AF",
    runBy: "Mulberry Tree",
    description:
      "The Mulberry Tree's quiz night, every Monday. Ring the pub on 01925 266930 to save a table for your team.",
    source: {
      label: "the Mulberry Tree's website",
      url: "https://www.greeneking.co.uk/pubs/cheshire/mulberry-tree-inn",
      checked: CHECKED,
    },
  },
  {
    id: "cat-and-lion-quiz",
    title: "Quiz and bingo",
    type: "quiz",
    when: { kind: "weekly", weekday: 1, start: "20:30" },
    venue: "Cat & Lion",
    area: "Stretton",
    runBy: "Cat & Lion",
    description:
      "Quiz and bingo every Monday night. No need to book: turn up, grab a table and join in.",
    source: {
      label: "the Cat & Lion's post on Facebook",
      url: "https://www.facebook.com/groups/343640623815760/search/?q=quiz%20night",
      checked: CHECKED,
    },
  },
  {
    id: "warrington-parkrun",
    title: "Warrington parkrun",
    type: "sport",
    when: { kind: "weekly", weekday: 6, start: "09:00" },
    venue: "Victoria Park",
    area: "Latchford",
    address: "Knutsford Road, WA4 1DG",
    price: "free",
    runBy: "parkrun volunteers",
    description:
      "A free, timed 5k every Saturday morning: run, jog or walk it. Register once on the parkrun website and bring your barcode.",
    source: {
      label: "parkrun's website",
      url: "https://www.parkrun.org.uk/warrington/",
      checked: CHECKED,
    },
  },

  // Sent in by Holly Tidd, who runs it, on 30 December 2026: a free listing.
  // No address was found for Cornerstone Coffee, so that run has no
  // Directions button.
  {
    id: "sunday-strides-sunday",
    title: "Sunday Strides run club",
    type: "sport",
    when: { kind: "weekly", weekday: 0, start: "10:00" },
    venue: "Outside Cornerstone Coffee",
    price: "free",
    ages: { detail: "Any age and ability" },
    runBy: "Holly Tidd",
    description:
      "A relaxed community run club to get moving and make new friends, free to join. Everyone stays for a coffee afterwards. Holly, a local personal trainer, posts the route and distance in the club's WhatsApp group the day before. Also runs on Thursday evenings.",
    source: { label: "the organiser", checked: SENT_IN },
  },
  {
    id: "sunday-strides-thursday",
    title: "Sunday Strides run club",
    type: "sport",
    when: { kind: "weekly", weekday: 4, start: "18:30" },
    venue: "The square, outside the Mulberry Tree",
    address: "Grappenhall Road, WA4 2AF",
    price: "free",
    ages: { detail: "Any age and ability" },
    runBy: "Holly Tidd",
    description:
      "The Thursday evening run of Sunday Strides, a relaxed community run club to get moving and make new friends, free to join. Holly, a local personal trainer, posts the route and distance in the club's WhatsApp group the day before. Also runs on Sunday mornings.",
    source: { label: "the organiser", checked: SENT_IN },
  },

  // Sent in by Jess Duckworth, who teaches it; she chose a free listing on
  // 30 December 2026, so no booking link.
  {
    id: "down-duck-yoga-flow",
    title: "Yoga Flow",
    type: "classes",
    when: { kind: "weekly", weekday: 4, start: "19:00", end: "20:00" },
    venue: "St Thomas's Church Hall",
    address: "9 Ellesmere Road, WA4 6DS",
    price: {
      tag: "\u00a38",
      detail: "\u00a38 a class, or \u00a325 for a 4 class pass",
    },
    ages: { detail: "All abilities, with options offered throughout" },
    runBy: "Down Duck Yoga",
    description:
      "A dynamic, energising yoga flow, using breath to guide movement through a range of poses, with a focus on balance and coordination. Higher energy, for a little more challenge. Bring your own mat, or ask ahead to borrow one.",
    source: { label: "the organiser", checked: SENT_IN },
  },

  // ─── On set dates ─────────────────────────────────────────────────────────
  {
    id: "pre-school-praise",
    title: "Pre-School Praise",
    type: "family",
    when: {
      kind: "dates",
      dates: [
        { date: "2027-01-06", start: "14:00", end: "15:00" },
        { date: "2027-01-20", start: "14:00", end: "15:00" },
      ],
    },
    venue: "St Wilfrid's Church",
    area: "Grappenhall",
    ages: {
      tag: "Ages 0 to 4",
      detail: "For children aged 0 to 4, with a parent or carer",
    },
    runBy: "St Wilfrid's Church",
    description:
      "For pre-school children and their parents or carers, on the first and third Wednesday of the month in term time.",
    source: {
      label: "St Wilfrid's events page",
      url: "https://www.achurchnearyou.com/church/12625/service-and-events/events-all/",
      checked: CHECKED,
    },
  },
  {
    id: "night-orienteering",
    title: "Night orienteering",
    type: "sport",
    when: { kind: "once", date: "2027-01-19", start: "18:00" },
    venue: "Mulberry Tree",
    address: "Grappenhall Road, WA4 2AF",
    price: {
      tag: "\u00a35",
      detail: "\u00a35 adults, \u00a32.50 under 16s, paid on the night",
    },
    ages: { detail: "Under 16s must come with an adult" },
    runBy: "Deeside Orienteering Club",
    description:
      "Find your way round the village in the dark, with the map on your phone. Choose a 40, 60 or 75 minute course on the night, on your own or as a group. Bring a torch, a high-vis top and your phone. Sign in from 5.30pm; starts are between 6pm and 7pm.",
    source: {
      label: "Deeside Orienteering Club on Facebook",
      url: "https://www.facebook.com/events/4496231177304173/",
      checked: CHECKED,
    },
  },
  {
    id: "soul-and-groove",
    title: "Soul and Groove vinyl night",
    type: "music",
    when: { kind: "once", date: "2027-01-23", start: "19:00" },
    venue: "The Olde Barn",
    area: "Grappenhall",
    address: "Bellhouse Lane, Grappenhall, WA4 2SG",
    price: { tag: "\u00a36", detail: "\u00a36 ahead, \u00a37 on the door" },
    booking: { kind: "link", url: OLDE_BARN_TICKETS, label: "Get tickets" },
    runBy: "The Bellhouse",
    description:
      "A night of soul and groove, all played from vinyl, in the Bellhouse's Olde Barn.",
    source: { label: "WeGotTickets", url: OLDE_BARN_TICKETS, checked: CHECKED },
  },
  {
    id: "tiny-tots-zoo",
    title: "Tiny Tots Zoo Adventure",
    type: "family",
    when: { kind: "once", date: "2027-01-25" },
    venue: "Walton Hall and Gardens",
    area: "Walton",
    price: { tag: "From \u00a310" },
    booking: { kind: "link", url: WALTON_EVENTS, ahead: true },
    ages: { tag: "Under 5s", detail: "For preschool children" },
    runBy: "Walton Hall and Gardens",
    description:
      "A zoo adventure at Walton Hall for preschool children and their grown-ups.",
    source: {
      label: "Walton Hall's events page",
      url: WALTON_EVENTS,
      checked: CHECKED,
    },
  },
  {
    id: "galentines-lokal",
    title: "Galentine's night",
    type: "food",
    when: { kind: "once", date: "2027-02-12", start: "19:00", end: "22:30" },
    venue: "Lokal Gastro Bar",
    address: "13 London Road, WA4 6SG",
    runBy: "Girls Just Wanna Have Fun",
    description:
      "A two-course meal from a set menu, with a gift from the organiser and one from Lokal. The start time is still to be confirmed.",
    source: {
      label: "the event on Facebook",
      url: "https://www.facebook.com/events/1146574901341183/",
      checked: CHECKED,
    },
  },
  {
    id: "warrington-blues-club",
    title: "Warrington Blues Club",
    type: "music",
    when: {
      kind: "dates",
      dates: [
        { date: "2027-02-19", start: "19:15" },
        { date: "2027-04-16", start: "19:15" },
        { date: "2027-05-22", start: "19:15" },
        { date: "2027-06-18", start: "19:15" },
        { date: "2027-08-20", start: "19:15" },
      ],
    },
    venue: "The Olde Barn",
    area: "Grappenhall",
    address: "Bellhouse Lane, Grappenhall, WA4 2SG",
    price: { tag: "\u00a315", detail: "\u00a315 ahead, \u00a318 on the door" },
    booking: { kind: "link", url: OLDE_BARN_TICKETS, label: "Get tickets" },
    runBy: "Warrington Blues Club",
    description:
      "Live blues bands, doors at 7.15pm. 19 February: The Gerry Jablonski Band with Killin' Floor. 16 April: The Stumble with Blackstone Blues. 22 May: Xander and the Peace Pirates. 18 June: The Dirt Road Band with The Hurricane Blues Band. 20 August: The Terraplanes with Dirty Ruby.",
    source: { label: "WeGotTickets", url: OLDE_BARN_TICKETS, checked: CHECKED },
  },
  {
    id: "walk-an-alpaca",
    title: "Walk an Alpaca",
    type: "outdoors",
    when: { kind: "once", date: "2027-02-28" },
    venue: "Walton Hall and Gardens",
    area: "Walton",
    price: { tag: "From \u00a330" },
    booking: { kind: "link", url: WALTON_EVENTS, ahead: true },
    runBy: "Walton Hall and Gardens",
    description: "Walk one of the alpacas at Walton Hall.",
    source: {
      label: "Walton Hall's events page",
      url: WALTON_EVENTS,
      checked: CHECKED,
    },
  },
  {
    id: "survivors-of-mild-peril",
    title: "Survivors of Mild Peril",
    type: "music",
    when: {
      kind: "dates",
      dates: [
        { date: "2027-04-25", start: "17:00" },
        { date: "2027-10-24", start: "17:00" },
      ],
    },
    venue: "Costello's",
    address: "23 Walton Road, WA4 6NJ",
    runBy: "Costello's",
    description: "Live music from Survivors of Mild Peril on a Sunday evening.",
    source: {
      label: "the event on Facebook",
      url: "https://www.facebook.com/events/1180983824493372/",
      checked: CHECKED,
    },
  },
  {
    id: "could-be-real-festival",
    title: "Could Be Real tribute festival",
    type: "music",
    when: { kind: "once", date: "2027-06-18", start: "15:00", end: "23:00" },
    venue: "Walton Hall and Gardens",
    area: "Walton",
    price: { tag: "From \u00a322.50" },
    booking: { kind: "link", url: WALTON_EVENTS, ahead: true },
    runBy: "Walton Hall and Gardens",
    description: "An afternoon and evening of tribute acts in the grounds.",
    source: {
      label: "Walton Hall's events page",
      url: WALTON_EVENTS,
      checked: CHECKED,
    },
  },
  {
    id: "daresbury-festival",
    title: "Daresbury Festival",
    type: "music",
    when: { kind: "once", date: "2027-06-19", start: "12:00", end: "23:00" },
    venue: "Walton Hall and Gardens",
    area: "Walton",
    price: { tag: "From \u00a347" },
    booking: { kind: "link", url: WALTON_EVENTS, ahead: true },
    ages: { tag: "18+", detail: "Over 18s only" },
    runBy: "Daresbury Festival",
    description: "A day-long music festival in the grounds of Walton Hall.",
    source: {
      label: "Walton Hall's events page",
      url: WALTON_EVENTS,
      checked: CHECKED,
    },
  },
  {
    id: "stockton-heath-festival",
    title: "Stockton Heath Festival",
    type: "community",
    when: { kind: "once", date: "2027-07-01", endDate: "2027-07-04" },
    venue: "Around the village",
    runBy: "Stockton Heath Festival volunteers",
    description:
      "Four days of events around the village, run by volunteers. The programme comes out nearer the time.",
    source: {
      label: "the festival's website",
      url: "https://www.stocktonheathfestival.co.uk/",
      checked: CHECKED,
    },
  },
];

export const previewEvent = (id: string) =>
  PREVIEW_EVENTS.find((event) => event.id === id) ?? null;
