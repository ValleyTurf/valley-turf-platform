// Page copy written for one city at a time (Ryan, 2026-12-23: "build out
// the pages that are the easiest wins"). Each entry is aimed at the
// searches Google already shows the site for in that city (Reports >
// Website & Speed > Easiest wins), e.g. "turf sanitizing chandler" and
// "turf pressure washing paradise valley".
//
// Rules: real services and approved facts only (serviceDetails.ts is the
// source). No prices, no distance or drive-time talk, no invented
// neighborhoods, landmarks or customer stories. Write each city from
// scratch: near-identical city pages are what the 2026-12-15 cleanup
// removed. Cities without an entry keep the shared layout.
export type CityContent = {
  // Browser/Google title; the site layout adds " | Valley Turf Revival".
  title: string;
  description: string;
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
  faqs: { question: string; answer: string }[];
};

export const CITY_CONTENT: Record<string, CityContent> = {
  phoenix: {
    title: "Turf Cleaning Company in Phoenix, AZ",
    description:
      "Full-service turf cleaning company in Phoenix, AZ. Deep cleaning, pressure washing, sanitizing, turf fluffing and pet odor removal. 5-star rated, free quotes.",
    sections: [
      {
        heading: "A turf cleaning company that knows artificial grass",
        paragraphs: [
          "Valley Turf Revival is a family-owned turf cleaning company, and we've cleaned more homes in Phoenix than in any other city. We specialize in artificial grass, so you get equipment and products meant for synthetic turf.",
          "We serve homes across Phoenix, from Ahwatukee and Laveen up through North Mountain and Deer Valley.",
        ],
      },
      {
        heading: "What our Phoenix turf cleaning service includes",
        paragraphs: ["A Full Revival Cleaning is a full-service visit, start to finish:"],
        bullets: [
          "Debris removal and edge cleaning along pavers, borders and walls.",
          "Pressure washing for stuck messes a garden hose won't move.",
          "Turf fluffing with a power broom, sometimes called reblooming, to stand flattened blades back up.",
          "Sanitizing and deodorizing spray that goes after the bacteria behind pet urine odor.",
          "A check of your infill, seams and drainage, with infill added where it's needed.",
        ],
      },
      {
        heading: "One visit or regular turf maintenance",
        paragraphs: [
          "Book us once, before a party or after a rough summer, or put your turf on a plan so it never gets that far. Plans run monthly, every other month, quarterly or semi-annually, and there's no contract.",
        ],
      },
    ],
    faqs: [
      {
        question: "How do I choose a turf cleaning company in Phoenix?",
        answer:
          "Ask what's included, what products touch your turf, and whether they check the infill. A good cleaning should clear debris, wash out buildup, treat odor in the infill layer, and brush the blades back up. Then read their recent reviews.",
      },
      {
        question: "How long does artificial turf cleaning take?",
        answer:
          "Most residential jobs take 45 minutes to 2 hours, depending on the size of your yard and how much has built up.",
      },
    ],
  },

  mesa: {
    title: "Artificial Turf Cleaning in Mesa, AZ",
    description:
      "Artificial turf and grass cleaning in Mesa, AZ. Our turf cleaners pressure wash, sanitize, remove pet urine odor and power brush your lawn. Free quotes.",
    sections: [
      {
        heading: "Mesa turf cleaners for lawns that have gone flat",
        paragraphs: [
          "Turf that looks worn out is often just packed down. Foot traffic, patio furniture and dogs push the blades flat, dust fills in around them, and the lawn starts to look older than it is.",
          "We clear it, wash it and run a power broom over it so the blades stand up again. If the infill has thinned out, we can add more so they stay up.",
        ],
      },
      {
        heading: "Turf pressure washing, done the right way",
        paragraphs: [
          "Pressure washing works on artificial grass when it's aimed at the problem: dried pet messes, spills and grime stuck to the blades. Too much pressure can push infill out of place, which is why we brush and level the infill afterward instead of just washing and leaving.",
        ],
      },
      {
        heading: "Pet stains and urine odor",
        paragraphs: [
          "If the smell comes back a day after you hose it down, it's in the infill. We rinse deep, then treat it with a hydrogen peroxide-based spray that sanitizes and deodorizes. It's safe for kids and pets to be back on the turf shortly after.",
        ],
      },
    ],
    faqs: [
      {
        question: "Can you pressure wash artificial turf without damaging it?",
        answer:
          "Yes, when it's done with care and used on stuck messes rather than blasted across the whole lawn. We follow it with brushing and check the infill level before we leave.",
      },
      {
        question: "Do you offer regular turf maintenance in Mesa?",
        answer:
          "Yes. After a first Full Revival Cleaning you can choose monthly, every other month, quarterly or semi-annual visits. There's no contract.",
      },
    ],
  },

  chandler: {
    title: "Turf Cleaning & Turf Sanitizing in Chandler, AZ",
    description:
      "Turf sanitizing and artificial turf cleaning in Chandler, AZ. We treat the bacteria in your infill, pressure wash messes and brush up the blades. Free quotes.",
    sections: [
      {
        heading: "What turf sanitizing does",
        paragraphs: [
          "A clean-looking lawn can still hold bacteria. It lives down in the infill, where pet urine and spills soak in and a hose doesn't reach. That's what sanitizing is for.",
          "We clear and rinse the turf first, because spraying over dirt does very little. Then we apply a hydrogen peroxide-based spray made to disinfect and deodorize. No bleach and no harsh chemicals.",
        ],
      },
      {
        heading: "Who asks us for it",
        paragraphs: ["Sanitizing is worth adding to a cleaning if you have:"],
        bullets: [
          "One or more dogs using the same patch every day.",
          "Little kids who play, crawl or picnic on the turf.",
          "A side yard or dog run that doesn't get much sun or airflow.",
          "A smell that comes back every time the weather warms up.",
        ],
      },
      {
        heading: "The rest of the cleaning",
        paragraphs: [
          "Sanitizing is one step. Your Chandler visit can also include debris removal, edge cleaning, pressure washing for stuck messes, power brushing and an infill check, so the lawn looks as good as it smells.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is turf sanitizing safe for dogs and kids?",
        answer:
          "Yes. The products we use are safe for kids and pets to be back on the turf shortly after treatment, and we'll tell you how long to wait before we go.",
      },
      {
        question: "How often should artificial turf be sanitized?",
        answer:
          "It depends on how many pets you have. Many of our recurring customers go quarterly, and homes with several dogs often choose monthly or every other month.",
      },
    ],
  },

  "queen-creek": {
    title: "Artificial Turf Cleaning & Deodorizing in Queen Creek, AZ",
    description:
      "Pet-safe artificial turf cleaning and deodorizing from a Queen Creek family business. Sanitizing, pressure washing and power brushing. Free quotes.",
    sections: [
      {
        heading: "Your Queen Creek turf cleaning company",
        paragraphs: [
          "Queen Creek is home. Valley Turf Revival is a family-owned business based right here, and we treat your lawn the way we'd want a neighbor to treat ours.",
        ],
      },
      {
        heading: "Which artificial grass deodorizer works best?",
        paragraphs: [
          "Store-bought turf deodorizers can help between cleanings, but most of them sit on top. If urine has already soaked into the infill, the smell comes back as soon as the scent fades.",
          "We flush the infill first, then apply a hydrogen peroxide-based deodorizer that breaks down the bacteria making the odor. Where pets use the yard the most, we can also add a pet-friendly infill that helps keep odor from building up again.",
        ],
      },
      {
        heading: "Pet-safe turf cleaning",
        paragraphs: [
          "Everything we put on your turf is safe for kids and pets. We don't use bleach. We'll let you know when the dogs can go back out, and it's usually not long.",
        ],
      },
    ],
    faqs: [
      {
        question: "What can I use between cleanings to keep turf from smelling?",
        answer:
          "Pick up waste quickly and rinse the spots your dog uses most. A turf-safe enzyme or deodorizing spray can help too. If the smell keeps coming back after a rinse, it's time for a deep clean.",
      },
      {
        question: "Do you clean small dog runs and side yards?",
        answer:
          "Yes. Tell us about the area in your quote request and add a photo if you have one. Smaller pet areas are often where odor is worst.",
      },
    ],
  },

  gilbert: {
    title: "Artificial Turf & Pet Turf Cleaning in Gilbert, AZ",
    description:
      "Pet turf cleaning service in Gilbert, AZ. We remove urine odor, sanitize the infill, pressure wash messes and brush your artificial grass back up. Free quotes.",
    sections: [
      {
        heading: "Pet turf cleaning for Gilbert homes",
        paragraphs: [
          "Artificial grass is great for dogs until the yard starts to smell like it. Rain and rinsing don't fully solve it, because urine settles under the blades and dries there.",
          "Our pet turf service starts with picking up what's on the surface, washes off anything stuck, rinses through the infill, and finishes with a deodorizing and disinfecting treatment.",
        ],
      },
      {
        heading: "No pets? Your turf still needs it",
        paragraphs: [
          "Dust, pollen and leaves work their way down between the blades and hold them flat. Over time water drains slower and the color looks dull. A Full Revival Cleaning clears that out and power brushes the lawn so it feels soft underfoot again.",
        ],
      },
      {
        heading: "Picking a schedule",
        paragraphs: ["A simple way to think about it:"],
        bullets: [
          "Several dogs: monthly or every other month.",
          "One dog, or a busy backyard: quarterly.",
          "No pets and light use: twice a year.",
        ],
      },
    ],
    faqs: [
      {
        question: "Will the pet smell really go away?",
        answer:
          "Our process treats the bacteria in the infill instead of covering the smell, so it doesn't just return in a few days. If you have several dogs, a recurring plan keeps it from building back up.",
      },
      {
        question: "Do I need to do anything before you arrive?",
        answer:
          "It helps to move light furniture and toys and to keep pets inside while we work. If there's a gate code, include it when you book.",
      },
    ],
  },

  scottsdale: {
    title: "Turf Cleaning & Pressure Washing in Scottsdale, AZ",
    description:
      "Artificial turf cleaning, turf pressure washing and pet turf maintenance in Scottsdale, AZ. Sanitizing, odor removal and power brushing. Free quotes.",
    sections: [
      {
        heading: "Keep Scottsdale turf looking like the day it went in",
        paragraphs: [
          "Turf is an investment, and it shows when it's cared for. Clean edges against the pavers, blades standing up, even color from one end to the other. That's what we're after on every visit.",
          "Scottsdale is one of the cities we clean in most.",
        ],
      },
      {
        heading: "Turf pressure washing and detail work",
        paragraphs: [
          "We use pressure washing where it counts: dried-on messes, spills, and grime along the edges. Then we work the whole lawn with a power broom to lift matted blades and level the infill.",
        ],
      },
      {
        heading: "Pet turf maintenance",
        paragraphs: [
          "If you have dogs, regular visits beat one big rescue. Each one includes debris removal, a rinse and a sanitizing, deodorizing treatment, so odor doesn't get the chance to settle in before guests come over.",
        ],
      },
    ],
    faqs: [
      {
        question: "Can you get rid of furniture dents and matted spots?",
        answer:
          "Usually, yes. Power brushing lifts most flattened areas. Turf that's been compressed for a long time may need a couple of visits, or more infill, to stand back up.",
      },
      {
        question: "Can you clean my turf before an event?",
        answer:
          "Send a quote request with your date and we'll tell you what we have open. A few days before the event is ideal.",
      },
    ],
  },

  "paradise-valley": {
    title: "Turf Cleaning & Pressure Washing in Paradise Valley, AZ",
    description:
      "Turf cleaning, turf pressure washing and sanitizing in Paradise Valley, AZ. Edge cleaning, pet odor removal and power brushing. Free quotes.",
    sections: [
      {
        heading: "Turf pressure washing in Paradise Valley",
        paragraphs: [
          "Turf set between pavers, around a pool or beside planters collects grit along every edge. We clean those edges, pressure wash what's stuck to the blades, and power broom the lawn to level the infill and lift the turf.",
        ],
      },
      {
        heading: "Turf sanitizing",
        paragraphs: [
          "For homes with pets, we finish with a hydrogen peroxide-based treatment that disinfects the infill and removes odor at the source. It's bleach free and safe for kids and pets shortly after we're done.",
        ],
      },
      {
        heading: "Upfront pricing by square foot",
        paragraphs: [
          "Our pricing is based on the square feet you want cleaned, whether that's one strip by the patio or the whole backyard. You'll have the price before any work begins, so there are no surprises.",
        ],
      },
    ],
    faqs: [
      {
        question: "What does a turf inspection look for?",
        answer:
          "We check drainage, seams and infill level while we're there. If something needs attention, we'll point it out.",
      },
      {
        question: "Can you set up regular visits?",
        answer:
          "Yes. We offer monthly, every other month, quarterly and semi-annual plans, and we can build a custom one. There's no contract.",
      },
    ],
  },

  tempe: {
    title: "Turf Cleaning & Sanitizing in Tempe, AZ",
    description:
      "Artificial turf cleaning, turf sanitizing and pressure washing in Tempe, AZ. Pet odor removal and power brushing for lawns and dog runs. Free quotes.",
    sections: [
      {
        heading: "Small yard, hard-working turf",
        paragraphs: [
          "The less turf you have, the more use each square foot gets. In a compact yard or dog run, the same few spots take all the foot traffic and all the pet messes, so they flatten and smell first.",
          "We clean those areas the same way we clean a big lawn: clear it, wash it, sanitize it, brush it.",
        ],
      },
      {
        heading: "Turf sanitizing and pressure washing",
        paragraphs: [
          "Pressure washing loosens what's stuck to the blades. Sanitizing takes care of what you can't see, the bacteria in the infill that causes odor. Doing both in one visit is what makes the difference last.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is my yard too small for a professional cleaning?",
        answer:
          "No. We price by square footage and clean yards of all sizes. Send us the rough size and a photo and we'll give you an upfront quote.",
      },
      {
        question: "How do I know if my turf needs sanitizing?",
        answer:
          "If you have pets, or there's a smell that returns after you rinse, bacteria has likely built up in the infill. A treatment that reaches that layer is what clears it.",
      },
    ],
  },

  "apache-junction": {
    title: "Artificial Grass Cleaning in Apache Junction, AZ",
    description:
      "Artificial grass and turf cleaning in Apache Junction, AZ. Dust and debris removal, pet turf odor treatment and power brushing. Free quotes.",
    sections: [
      {
        heading: "Artificial grass cleaning that gets the dust out",
        paragraphs: [
          "Desert dust doesn't stay on top of artificial grass. It sifts down between the blades and packs into the infill, and that's when a lawn starts looking gray and draining slowly.",
          "Blowing it off moves the leaves and leaves the dust. We power broom the turf to bring that buildup to the surface, clear it away, and brush the blades upright again.",
        ],
      },
      {
        heading: "Pet turf in Apache Junction",
        paragraphs: [
          "Dogs on turf? We rinse through the infill and treat it with a deodorizing, disinfecting spray that's safe for pets. If an area gets heavy use, we can add a pet-friendly infill to help hold odor down.",
        ],
      },
    ],
    faqs: [
      {
        question: "What should I do for my turf after a dust storm?",
        answer:
          "Let it settle, clear leaves and larger debris, then rinse lightly. If the turf still looks dull or feels gritty, the dust has worked its way into the infill and needs a deeper cleaning.",
      },
      {
        question: "Do you clean artificial grass that's several years old?",
        answer:
          "Yes. Older turf often has the most to gain. Not every lawn will look brand new after one visit, and we'll be upfront with you about what to expect from yours.",
      },
    ],
  },

  maricopa: {
    title: "Turf Cleaning in Maricopa, AZ",
    description:
      "Looking for turf cleaning near you in Maricopa, AZ? Artificial grass cleaning, pet odor removal, sanitizing and power brushing. Free quotes.",
    sections: [
      {
        heading: "Turf cleaning near you in Maricopa",
        paragraphs: [
          "If you've been searching for turf cleaners near you, you've found us. We clean artificial grass at homes in the city of Maricopa, and getting started is simple: send a quote request with your rough turf size and a photo, and we'll come back with an upfront price.",
        ],
      },
      {
        heading: "What we take care of",
        paragraphs: ["You can book a one-time cleaning or a recurring plan. Either way, we handle:"],
        bullets: [
          "Leaves, dust and debris, including along the edges.",
          "Dried pet messes and pet urine odor.",
          "Flat, matted blades in walkways and play areas.",
          "Low infill that leaves the turf thin or uneven.",
        ],
      },
    ],
    faqs: [
      {
        question: "How soon will I hear back about a quote?",
        answer:
          "We typically respond within one business day with pricing and scheduling. You can also call or text us at (480) 331-4596.",
      },
      {
        question: "Do I have to sign up for a plan?",
        answer:
          "No. One-time cleanings are fine. If you'd like to stay ahead of it, we have monthly, every other month, quarterly and semi-annual plans, with no contract.",
      },
    ],
  },

  "san-tan-valley": {
    title: "Artificial Turf Cleaning in San Tan Valley, AZ",
    description:
      "Artificial turf and pet turf cleaning in San Tan Valley, AZ. Debris removal, urine odor treatment, sanitizing and power brushing. Free quotes.",
    sections: [
      {
        heading: "Turf cleaning for busy San Tan Valley backyards",
        paragraphs: [
          "Trampolines, playsets, dogs, birthday parties. Backyard turf gets used hard, and it's easy to miss how much has built up until someone sits down on it.",
          "We take it back to clean: debris out, stuck messes washed off, odor treated, and the blades brushed up so it's soft to play on again.",
        ],
      },
      {
        heading: "Keep it that way",
        paragraphs: [
          "Between visits, blow or rake off leaves, pick up after pets and rinse the spots they use most. A recurring plan covers the deeper work: sanitizing, power brushing, edge cleaning and an infill check.",
        ],
      },
    ],
    faqs: [
      {
        question: "Is it safe for my kids to play on the turf after a cleaning?",
        answer:
          "Yes. The products we use are safe for kids and pets, and we'll tell you how long to wait before anyone goes back on it.",
      },
      {
        question: "Can you clean under a trampoline or playset?",
        answer:
          "Turf under heavy equipment is hard to reach. If you can move lighter items before we arrive, we can clean those spots along with the rest.",
      },
    ],
  },
};
