/**
 * predict_core.js — pure, testable next-word rules for predictive (T9) mode.
 *
 * Shared by:
 *   - predict_rules.js        (the live wrapper around T9Mode)
 *   - js/config.js            (the test box on config.html)
 *   - tools/test_predict.mjs  (Node tests)
 *
 * A rule set maps a digit sequence to a rule:
 *   { "4":    { "first": "I" },
 *     "4663": { "home": ["headed", "going"], "good": ["very", "so"] } }
 *   - "first": always put that word at the front (inserted if TouchPal lacks it).
 *   - any other key: a candidate word -> list of "before words". A before-word
 *     is one word or a phrase of up to 3 words ("had to"); it matches when the
 *     words just before the cursor end with it.
 *   - before-word "^" means "no previous word" (start of the field, or a
 *     . ! ? or newline between the previous word and the cursor).
 *
 * Resulting order: "first"; then the rule's words whose context matches,
 * longest phrase first, then in rule order; then the rule's other words in
 * rule order (always shown, inserted if TouchPal lacks them); then the rest of
 * TouchPal's list. Rules are compiled once per rule object (compile()).
 *
 * No DOM, no timers, no globals here. Works in the browser and in Node.
 */

(function (root) {
  "use strict";

  var DEFAULTS = {
    enabled: true,
    rules: {
      "4": { "first": "i" },
      "26": {
        "am": ["i", "so", "where", "how", "who", "yes"],
        "an": ["is", "was", "in", "for", "as", "such", "with", "like", "have", "had", "get", "got", "not", "it's", "there's", "make", "take", "need", "want", "be", "to", "on", "under", "alongside", "without", "having"]
      },
      "43": {
        "if": ["even", "as", "see", "what", "only", "check", "ask", "wonder", "matter"],
        "he": ["said", "when", "because", "then", "think", "hope", "until", "and", "but", "if"]
      },
      "46": {
        "in": ["come", "get", "is", "was", "be", "log", "sign", "check", "live", "put", "plug", "all", "back", "are so"],
        "I'm": ["^", "and", "but", "because", "think", "guess", "hope", "now", "so"],
        "go": ["to", "let's", "lets", "can", "will", "should", "gotta", "wanna", "must", "i'll", "could", "usually", "typically"]
      },
      "63": {
        "of": ["one", "some", "out", "all", "because", "instead", "kind", "sort", "lot", "lots", "most", "part", "full", "think", "thinking", "front", "top", "side", "couple", "bunch", "piece", "none", "each", "many", "both", "sick", "tired", "afraid", "scared", "proud", "aware", "end", "rest", "inside", "outside", "ahead", "middle", "half", "gist"],
        "me": ["^", "to", "for", "with", "tell", "give", "let", "help", "call", "text", "send", "show", "ask", "told", "gave", "sent", "called", "texted", "asked", "love", "hate", "like", "miss", "about", "without", "behind", "than", "and", "excuse", "remind", "bother", "from", "at", "made", "make", "bug", "near", "remember", "by", "next to", "messed", "needed", "got", "had", "put", "turned", "shot"]
      },
      "66": {
        "on": ["come", "hold", "turn", "turned", "put", "going", "based", "depends", "rely", "count", "log", "logged", "sign", "keep", "go", "goes", "went", "right", "click", "tap", "sit", "work", "working", "focus", "agree", "comment", "catch", "move", "moving", "carry", "and", "so", "early", "later", "out", "back", "it's", "its", "still"],
        "no": ["^", "oh", "say", "said", "says", "there's", "theres", "have", "had", "has", "got", "with", "means", "yes", "or", "absolutely", "definitely", "almost", "no"]
      },
      "68": { "first": "Mt." },
      "227": {
        "car": ["the", "my", "your", "his", "her", "our", "their", "new", "old", "rental", "police", "race", "sports", "electric", "in the", "in my", "out of the", "get in the", "rent a", "drive", "driving", "park", "parked", "parking", "wash my", "wash the"],
        "bar": ["dive", "wine", "piano", "karaoke", "tiki", "hotel", "salad", "candy", "granola", "protein", "chocolate", "snack", "raw", "open", "search", "tool", "status", "progress", "menu", "at the", "to the", "at a", "to a", "raise the", "set the"],
        "cap": ["no", "baseball", "bottle", "knee", "ice", "polar", "salary", "market", "gas", "lens", "dunce", "thinking", "swim", "shower", "graduation", "hard"],
        "abs": ["pack", "washboard", "toned", "tight", "lower", "upper", "core", "rock hard", "work", "working", "train", "training", "sore", "ripped", "defined", "flat"],
        "BBQ": ["korean", "backyard", "family", "summer", "company", "texas", "memphis", "carolina", "kansas city", "having a", "have a", "had a"],
        "CBS": ["on", "watching", "watch", "aired on", "from"]
      },
      "228": {
        "cat": ["the", "a", "my", "your", "our", "his", "her", "black", "fat", "cute", "dog and", "the dog and"],
        "act": ["to", "an", "just", "please", "don't", "didn't", "how to", "they"],
        "bat": ["baseball", "vampire", "fruit", "at", "cricket", "wiffle", "up to"]
      },
      "233": {
        "bed": ["go to", "going to", "went to", "time for", "ready for", "in", "the", "my", "your", "his", "her", "out of", "before", "bunk", "king", "queen", "twin"],
        "add": ["please", "i'll", "can", "could", "will", "just", "you", "we", "also", "and", "let me"]
      },
      "246": {
        "bin": ["the", "a", "trash", "recycling", "recycle", "garbage", "compost", "storage", "litter", "laundry", "toy", "bread", "dust", "wheelie", "green", "blue", "in the", "into the", "in a"],
        "ago": ["years", "year", "days", "day", "weeks", "week", "months", "month", "hours", "hour", "minutes", "minute", "seconds", "second", "while", "long", "time", "decade", "decades", "moments", "ages", "so long", "little while"],
        "aim": ["to", "i", "we", "they", "you", "take", "took", "taking", "an", "main", "primary", "good", "bad", "perfect", "steady", "lock", "with", "i'll", "we'll", "they'll", "will"],
        "bio": ["my", "your", "his", "her", "their", "our", "in my", "in your", "link in", "short", "author", "instagram", "twitter", "profile", "quick", "update", "updated", "updating"]
      },
      "266": { "first": "com" },
      "287": {
        "cup": ["coffee", "tea", "sippy", "measuring", "paper", "plastic", "solo", "red", "world", "stanley", "yeti", "half", "quarter", "third", "one", "big", "small", "little", "suction", "egg", "half a", "a coffee", "a tea", "of"],
        "bus": ["school", "city", "tour", "party", "shuttle", "greyhound", "decker", "by", "on the", "off the", "take the", "took the", "taking the", "catch the", "caught the", "miss the", "missed the", "missed my", "ride the", "wait for the", "the school", "a school", "on a"],
        "CVS": ["at", "to", "from", "at the", "to the", "go to", "going to", "went to", "stop at", "stopped at", "stop by", "pick up at", "picked up at", "local", "nearest", "the nearest", "from the"]
      },
      "328": {
        "eat": ["to", "i", "we", "you", "can", "let's", "gonna", "wanna", "didn't", "don't", "will", "should", "must", "going to", "time to", "want to"],
        "fat": ["so", "too", "very", "low", "body", "big", "the", "a", "fat", "got", "is", "was", "been", "be"]
      },
      "363": {
        "end": [],
        "DnD": ["play", "playing", "played", "plays", "our", "run", "running", "ran", "dm", "dming", "love", "about", "weekly", "some", "more", "tonight's"]
      },
      "423": {
        "had": ["^", "i", "you", "we", "they", "he", "she", "it", "who", "that", "which", "have", "has", "never", "already", "just", "also", "finally", "once", "must", "i've", "we've", "you've"],
        "ice": ["an", "the", "some", "more", "no", "with", "on", "put", "get", "need", "dry", "black", "thin", "shaved", "crushed", "bag of", "cup of", "break the", "put some", "get some", "on thin"]
      },
      "427": {
        "has": ["^", "he", "she", "it", "who", "that", "which", "this", "what", "everyone", "nobody", "someone", "anyone", "everything", "nothing", "mom", "dad", "already", "also", "never", "just", "still", "always"],
        "gas": ["get", "got", "getting", "need", "needs", "out of", "low on", "ran out of", "cheap", "natural", "tear", "laughing", "pump", "for", "pay for", "step on the", "costco", "the", "own", "my", "your", "you", "her", "him", "me"],
        "gap": ["a", "mind the", "wage", "pay", "generation", "age", "knowledge", "skills", "gender", "year", "bridge the", "close the", "fill the", "huge", "big", "small", "air", "time"]
      },
      "463": { "first": "god" },
      "524": {
        "lag": ["jet", "input", "network", "server", "so much", "some", "bad", "any", "no", "lot of", "of", "there's", "much", "massive", "huge", "little", "slight", "time", "the"]
      },
      "543": {
        "kid": ["the", "my", "a", "your", "our", "his", "her", "good", "little", "big", "new", "other"],
        "lie": ["don't", "didn't", "won't", "not", "never", "i", "you", "to", "white", "total", "complete", "must", "gonna"]
      },
      "627": {
        "nap": ["a", "take a", "taking a", "took a", "his", "her", "quick", "afternoon", "short", "power", "needs a", "long"],
        "map": ["the", "google", "apple", "on the", "road", "treasure", "check the"]
      },
      "729": {
        "say": ["to", "would", "could", "should", "can", "can't", "cannot", "did", "didn't", "does", "doesn't", "do", "don't", "will", "won't", "i'd", "you'd", "i'll", "let", "let's", "lets", "gonna", "wanna", "must", "might", "what", "people", "they"],
        "pay": ["have to", "need to", "has to", "had to", "got to", "gotta", "you'll"],
        "saw": ["i", "he", "she", "it", "who", "finally", "already", "also", "once", "first", "last", "never", "ever", "see"]
      },
      "733": {
        "see": ["^", "i", "you", "we", "to", "i'll", "you'll", "we'll", "can", "can't", "could", "let's", "lets", "us", "gonna", "wanna", "will", "won't", "did", "didn't", "don't", "come", "just", "never", "must", "might", "should", "would", "and", "cant"],
        "red": ["the", "a", "bright", "dark", "light", "deep", "big", "in", "is", "was", "turned", "turn", "looks", "painted", "seeing", "color", "my", "our", "their", "his", "her", "your"],
        "pee": ["dog", "cat", "puppy", "kitty", "baby", "pee", "accidentally", "go", "had to", "have to", "has to", "gotta", "need to"]
      },
      "769": {
        "soy": ["^", "with", "no", "extra", "some", "more", "organic", "dark", "light", "contains", "free of", "allergic to", "little", "ordered a", "got a", "picked up a", "gave them a", "gave her a", "gave you a", "got you a", "gave him a", "got him a", "ordered you a", "the"],
        "row": ["in a", "front", "back", "first", "second", "third", "last", "top", "bottom", "next", "same", "each", "every", "whole", "new", "death", "skid", "end", "one", "two", "three"],
        "sox": ["red", "white", "boston", "chicago", "the red", "the white", "go"]
      },
      "2273": {
        "care": ["take", "don't", "dont", "doesn't", "didn't", "won't", "couldn't", "could", "i", "we", "they", "who", "really", "health", "child", "day", "self", "skin", "customer", "urgent", "intensive", "with"],
        "card": ["credit", "debit", "gift", "birthday", "christmas", "business", "greeting", "thank you", "sd", "sim", "memory", "report", "library", "id", "wild", "trump", "yellow", "post", "playing", "draw a", "pull a", "play a", "costco", "target", "amazon", "home depot", "amex", "capital one", "discover"],
        "case": ["in", "just in", "in any", "in that", "in this", "that's the", "worst", "best", "phone", "pencil", "court", "test", "use", "edge", "lower", "upper", "pillow", "brief", "basket", "head", "nut", "open", "one"],
        "base": ["data", "home", "air", "military", "naval", "army", "space", "first", "second", "third", "fan", "user", "code", "knowledge", "power", "touch", "off", "on"],
        "bare": ["stripped", "laid", "with my", "with his", "with her", "with their"],
        "cape": ["superhero", "wearing", "wear", "wore"],
        "barf": ["gonna", "about to", "going to", "might", "wanna", "made me", "make me", "dog", "cat", "baby"],
        "acre": ["an", "per", "half", "quarter"],
        "bard": ["playing a", "lore", "swords", "eloquence", "valor", "glamour", "spirits", "creation", "whispers", "elf", "gnome", "halfling", "tiefling", "dwarf", "human", "drow", "dragonborn", "level"]
      },
      "2665": {
        "book": ["the", "my", "your", "his", "her", "new", "good", "favorite", "comic", "audio", "picture", "library", "cook", "note", "face"],
        "cool": ["^", "so", "very", "really", "pretty", "super", "too", "that's", "thats", "it's", "its", "is", "was", "sounds", "looks", "seems", "how", "kinda", "real", "oh", "stay", "keep", "be"],
        "cook": ["i", "you", "we", "i'll", "we'll", "let's", "gonna", "wanna", "can", "can't", "could", "should", "will", "home", "slow", "pressure", "and", "who"]
      },
      "3337": {
        "deep": ["so", "too", "very", "really", "pretty", "knee", "waist", "ankle", "skin", "feet", "inches", "dig", "digging", "go", "get", "got", "running", "how", "in", "take a", "took a", "a little", "in too", "that's"],
        "fees": ["late", "no", "any", "hidden", "extra", "service", "delivery", "processing", "bank", "legal", "school", "tuition", "monthly", "annual", "membership", "closing", "high", "pay", "paid", "paying", "those", "these", "fines and"],
        "deer": ["baby", "whitetail", "dead", "two", "three", "hit a", "saw a", "see a", "hit some", "saw some", "herd of", "bunch of", "family of"],
        "feds": ["call the", "calling the", "called the", "tell the", "by the", "from the", "with the", "to the"]
      },
      "3463": {
        "fine": ["^", "i'm", "im", "it's", "its", "is", "was", "be", "that's", "thats", "all", "just", "totally", "perfectly", "sounds", "seems", "looks", "pretty", "doing", "feel", "feels", "feeling", "are", "we're", "you're", "fine", "smells"],
        "find": ["to", "i", "you", "we", "they", "can", "can't", "could", "couldn't", "didn't", "don't", "will", "i'll", "we'll", "gonna", "wanna", "might", "please", "let me", "help me", "trying to", "try to", "hard to", "easy to", "able to", "can't seem to", "good", "rare", "nice"],
        "dine": ["wine and", "place to", "where to", "out to"],
        "dime": ["one", "nickel", "penny", "every", "a thin", "on a", "stop on a", "turn on a", "not a", "worth a", "nickel and", "ten cents a"]
      },
      "3526": {
        "flan": ["the", "a", "some", "caramel", "coconut", "chocolate", "cheese", "egg", "pumpkin", "mexican", "homemade", "make", "made", "making", "bake", "baked", "love", "eat", "ate", "for", "piece of", "slice of"]
      },
      "3663": {
        "done": ["^", "i'm", "im", "we're", "were", "you're", "all", "be", "been", "is", "was", "are", "have", "has", "had", "just", "almost", "nearly", "well", "it's", "its", "not", "so", "get it", "got it", "get this", "when you're", "after i'm"],
        "food": ["the", "some", "good", "fast", "junk", "comfort", "street", "chinese", "mexican", "thai", "indian", "italian", "japanese", "dog", "cat", "baby", "pet", "more", "any", "eat", "order", "ordered", "grab", "grabbing", "much", "great", "no", "get some", "got some", "need"],
        "fond": ["very", "quite", "grown", "particularly", "especially", "rather", "awfully", "fairly", "become", "became", "becoming", "always been", "most"],
        "dome": ["glass", "geodesic", "thunder", "golden", "snow", "ice", "sky", "heat", "stadium", "under the", "the capitol"]
      },
      "3825": {
        "duck": ["rubber", "little", "baby", "sitting", "quacking", "lame", "ugly", "roast", "peking", "duck", "that", "those", "this", "which"],
        "fuck": ["^", "the", "oh", "holy", "for", "mother", "fuck"],
        "dual": ["with", "has", "have", "supports", "support", "enable", "use", "using", "run", "running", "features", "in"]
      },
      "4263": {
        "game": ["the", "a", "this", "that", "football", "video", "board", "card", "next", "big", "great", "whole", "ball", "play the"],
        "hand": ["my", "your", "his", "her", "left", "right", "other", "second", "hold my", "helping", "give a", "lend a", "raise your", "on the"]
      },
      "4327": {
        "hear": ["to", "i", "you", "we", "they", "can", "can't", "could", "couldn't", "didn't", "don't", "will", "i'll", "wanna", "gonna", "never", "let me", "did you", "can you", "want to", "love to", "glad to", "sorry to", "nice to", "good to", "happy to", "hard to", "sad to"],
        "gear": ["the", "my", "your", "his", "her", "our", "their", "new", "old", "some", "all", "more", "this", "that", "camping", "hiking", "fishing", "rain", "winter", "ski", "golf", "baseball", "soccer", "hockey", "sports", "gym", "running", "bike", "camera", "safety", "protective", "landing", "high", "low", "first", "second", "third", "reverse", "top", "shift", "shifting", "switch", "pack", "packed", "packing", "in"],
        "heap": ["a", "in a", "whole", "big", "giant", "huge", "scrap", "trash", "compost", "junk", "burning"]
      },
      "4663": {
        "good": ["very", "so", "pretty", "a", "looks", "feel", "feels", "is", "too", "sounds"],
        "home": ["headed", "heading", "head", "going", "went", "back", "at", "get", "got", "getting", "come", "came", "coming", "walking", "walked", "driving", "drove", "way"],
        "gone": ["already", "has", "have", "had", "been", "long", "all", "were", "are"]
      },
      "5296": {
        "lawn": ["the", "my", "your", "his", "her", "front", "back", "mow", "mowing", "mowed", "mow the", "on the", "off the", "off my", "care", "chair", "mower"]
      },
      "7448": {
        "shit": ["^", "holy", "oh", "the", "no", "this", "that", "some", "all", "bull", "piece of", "full of", "give a", "what the", "like", "same", "crazy", "weird", "deep", "hot", "tough", "dog", "chicken", "talk", "talking", "my", "your", "so", "of", "and", "good", "bad", "turtle", "stupid", "dumb", "kind of", "taking a", "a", "fat", "monster", "gigantic", "tiny little", "flecks of"],
        "shiv": ["prison", "homemade", "makeshift", "with a", "pulled a", "pull a", "a prison", "shanked"]
      },
      "7825": {
        "puck": ["the", "a", "hockey", "air", "loose", "frozen"],
        "suck": ["^", "you", "they", "these", "those", "would", "will", "does", "doesn't", "did", "didn't", "must", "might", "gonna", "kinda", "really", "totally", "still", "both", "all"]
      },
      "8436": {
        "then": ["and"],
        "them": ["of"]
      },
      "8733": {
        "used": ["i", "you", "we", "they", "he", "she", "it", "i'm", "im", "we're", "you're", "get", "got", "getting", "be", "been", "was", "were", "is", "not", "barely", "never", "rarely", "gently", "lightly", "slightly", "commonly", "widely", "often", "most", "less", "to be", "can be", "could be", "buy a", "bought a"],
        "tree": ["the", "christmas", "xmas", "family", "apple", "oak", "pine", "palm", "maple", "cherry", "big", "old", "fallen", "shade", "dead", "fake", "real", "climb", "climbed", "climbing", "decorate", "decorating", "decorated", "plant", "planted", "up a", "up the", "trim the", "under the", "a", "any", "some", "no"]
      },
      "9255": {
        "walk": ["to", "a", "take a", "go for a", "went for a", "going for a", "took a", "short", "long", "quick", "nice", "i", "we", "i'll", "we'll", "let's", "lets", "gonna", "wanna", "can", "can't", "could", "should", "will", "cake", "board", "moon", "dog"],
        "wall": ["the", "on the", "off the", "against the", "brick", "stone", "great", "retaining", "fire", "pay", "climbing", "bedroom", "kitchen", "bathroom", "accent", "drywall", "behind the", "hit a", "into a"],
        "y'all": ["^", "hey", "hi", "are", "did", "do", "have", "were", "what", "how", "where", "when", "love", "miss", "see", "thank", "thanks", "for", "with", "if", "all of", "both of"]
      },
      "9327": {
        "year": ["this", "last", "next", "every", "a", "per", "each", "one", "new", "whole", "all", "that", "the", "same", "school", "fiscal", "leap", "calendar", "gap", "half a", "happy new", "previous", "following", "first", "second", "third", "freshman", "sophomore", "junior", "senior"],
        "wear": ["to", "i", "you", "we", "they", "i'll", "gonna", "wanna", "can't", "don't", "didn't", "won't", "will", "would", "could", "should", "must", "not", "never", "always", "usually", "sometimes", "what to", "should i", "going to"],
        "webs": ["spider", "tangled", "spin", "spinning", "spun", "complex"]
      },
      "34637": {
        "diner": ["local", "old", "greek", "favorite", "chrome", "hour", "night", "fellow", "at the", "to the", "from the", "in the", "the old"],
        "finds": ["he", "she", "it", "who", "that", "which", "everyone", "nobody", "someone", "anyone", "rare", "great", "cool", "new", "thrift", "flea market", "yard sale", "garage sale", "estate sale", "my", "our"],
        "fines": ["pay", "paid", "paying", "late", "library", "parking", "traffic", "heavy", "huge", "hefty", "steep", "big", "any", "fees and", "the late"],
        "finer": ["much", "even", "far", "way", "slightly", "bit", "little", "no", "enjoy the", "appreciate the", "love the", "one of the"],
        "dimes": ["two", "three", "four", "five", "ten", "some", "nickels", "pennies", "nickels and", "quarters and", "roll of", "stack of", "drop", "drops", "dropping", "dropped", "dishing"],
        "dines": ["wines and", "family that", "where he", "where she"]
      },
      "38257": {
        "fucks": ["no", "zero", "any", "two", "it", "that", "this", "he", "she", "who", "totally", "really"],
        "ducks": ["the", "rubber", "baby", "little", "feeding", "some", "those", "three", "many", "mighty", "sitting", "lame", "anaheim", "oregon"]
      },
      "64448": {
        "might": ["i", "you", "we", "they", "he", "she", "it", "that", "this", "which", "who", "there", "and"],
        "night": ["last", "good", "every", "all", "one", "the", "a", "at", "late", "tomorrow", "date", "movie", "game", "friday", "saturday", "sunday", "monday", "tuesday", "wednesday", "thursday"]
      },
      "78257": {
        "sucks": ["^", "that", "this", "it", "he", "she", "which", "who", "what", "life", "work", "traffic", "everything", "weather", "really", "totally", "kinda", "still", "honestly", "just"],
        "pucks": ["hockey", "two", "three", "some", "those", "many", "practice", "rubber", "black", "shoot", "shooting", "pass", "passing", "air hockey", "sticks and", "stick and"],
        "rucks": ["heavy", "weighted", "long", "morning", "daily", "weekly", "military", "army", "my", "our", "their", "doing", "did", "go on", "went on", "more"]
      },
      "84373": {
        "there": ["over", "out", "get", "go", "going", "went", "be", "is", "was", "from", "hi", "hey", "hello", "right", "up", "down", "back", "around", "here and", "stay", "still", "sitting", "been", "got", "see you", "meet you", "is it", "anyone", "you"],
        "these": ["all", "of", "for", "like", "try", "buy", "bought", "need", "wear", "love", "check", "use", "take", "eat", "see", "one of", "what are", "where are", "how are", "are all", "all of", "any of", "some of", "none of", "both of", "give you", "gave you", "provide you", "gift you", "understand", "know", "want", "to"]
      },
      "87825": {
        "usual": ["as", "than", "per", "more than", "less than", "earlier than", "later than", "better than", "worse than", "business as", "as per"],
        "truck": ["the", "a", "my", "your", "his", "her", "our", "their", "pickup", "fire", "food", "garbage", "trash", "tow", "dump", "semi", "moving", "delivery", "mail", "monster", "box", "big", "new", "old", "ice cream", "drive", "driving", "drove", "rent a", "in the", "in my", "back of the", "bed of the"]
      },
      "386546": { "first": "Dunkin'" },
      "942855": { "first": "what'll" },
      "6333673": {
        "offense": ["no", "take", "took", "taking", "takes", "the", "an", "on", "good", "great", "bad", "first", "second", "criminal", "minor", "major", "serious", "federal"]
      },
      "27696464": {
        "crowning": ["the", "a", "her", "his", "their", "its", "crowning", "baby's", "baby is", "she's", "started", "starting", "is", "was"]
      },
      "244253452": { "first": "Chick-fil-A" }
    }
  };

  var NONE = "^";
  var hasOwn = Object.prototype.hasOwnProperty;


  function fixQuotes(s) { return String(s).replace(/[‘’]/g, "'"); }

  /** Case-insensitive key for a candidate word ("I'm" -> "i'm", "D&D" -> "d&d"). */
  function wordKey(w) { return fixQuotes(w).toLowerCase(); }

  /**
   * Normalize a previous word / before-word for comparison: lowercase, outer
   * punctuation stripped, inner apostrophes kept. Empty / null / "^" -> "^".
   */
  function prevKey(p) {
    if (p == null) return NONE;
    var s = fixQuotes(p).toLowerCase()
      .replace(/^[^a-z0-9À-ɏ']+|[^a-z0-9À-ɏ']+$/g, "")
      .replace(/^'+|'+$/g, "");
    return s || NONE;
  }

    /**
   * Up to `max` words before the cursor (default 3), most recent first:
   * "I had to " -> ["to", "had", "I"]. The text must not include the word
   * being composed. Stops at a sentence boundary (. ! ? or newline between two
   * words); a boundary right before the cursor gives [] ("^", no previous
   * word). Commas and other punctuation don't break a phrase.
   */
  function prevWordsFromText(text, max) {
    if (max == null) max = 3;
    var out = [];
    if (!text) return out;
    var s = fixQuotes(text);
    // Words: letters (ASCII + Latin-1/Latin Extended, for Spanish etc.) and apostrophes.
    var re = /[A-Za-zÀ-ɏ']+/g, m, words = [];
    while ((m = re.exec(s))) words.push({ w: m[0], start: m.index, end: m.index + m[0].length });
    var after = s.length;
    for (var i = words.length - 1; i >= 0 && out.length < max; i--) {
      if (/[.!?\n]/.test(s.slice(words[i].end, after))) break;
      var w = words[i].w.replace(/^'+|'+$/g, "");
      if (!w) break;               // a lone apostrophe, as prevWordFromText always did
      out.push(w);
      after = words[i].start;
    }
    return out;
  }

  /** The single word before the cursor, or null ("^"). See prevWordsFromText. */
  function prevWordFromText(text) {
    return prevWordsFromText(text, 1)[0] || null;
  }

  /**
   * Normalize reorder()'s previous-word argument to prevKey'ed words, most
   * recent first. null / "" / "^" / [] -> []. An array is already most recent
   * first (the keyboard). A string is what a person typed in a test box, in
   * reading order: "had to" -> ["to", "had"].
   */
  function normalizePrev(prev) {
    var list;
    if (prev == null) return [];
    if (Array.isArray(prev)) list = prev;
    else list = String(prev).trim().split(/\s+/).reverse();
    var out = [];
    for (var i = 0; i < list.length; i++) {
      if (typeof list[i] !== "string") continue;
      var k = prevKey(list[i]);
      if (k !== NONE) out.push(k);
    }
    return out;
  }

  /**
   * Normalized key for a before-word entry: "^" stays "^", otherwise each word
   * through prevKey, joined with one space ("Had  To," -> "had to"). null when
   * nothing is left.
   */
  function phraseKey(entry) {
    var t = String(entry).trim();
    if (t === NONE) return NONE;
    var parts = t.split(/\s+/), out = [];
    for (var i = 0; i < parts.length; i++) {
      var k = prevKey(parts[i]);
      if (k !== NONE) out.push(k);
    }
    return out.length ? out.join(" ") : null;
  }

  /**
   * One rule -> { first, order, index }. order: the rule's words as listed.
   * index: phrase key -> [{ word, k, pos }], k = words in the phrase ("^" = 1),
   * pos = the word's place in order.
   */
  function compileRule(rule) {
    var first = (typeof rule.first === "string" && rule.first) ? rule.first : null;
    var order = [];
    var index = Object.create(null);
    for (var word in rule) {
      if (!hasOwn.call(rule, word) || word === "first") continue;
      var list = rule[word];
      if (!Array.isArray(list)) continue;
      var pos = order.length;
      order.push(word);
      for (var i = 0; i < list.length; i++) {
        if (typeof list[i] !== "string") continue;
        var key = phraseKey(list[i]);
        if (key === null) continue;
        var k = key === NONE ? 1 : key.split(" ").length;
        (index[key] || (index[key] = [])).push({ word: word, k: k, pos: pos });
      }
    }
    return { first: first, order: order, index: index };
  }

  // Compiled rules, keyed by the rule object itself. predict_config.js builds a
  // new rules object whenever the saved text changes, and the test boxes parse
  // the editor's JSON on every run, so a new rule is never served from cache.
  var cache = typeof WeakMap === "function" ? new WeakMap() : null;
  function compiled(rule) {
    if (!cache) return compileRule(rule);
    var c = cache.get(rule);
    if (!c) { c = compileRule(rule); cache.set(rule, c); }
    return c;
  }

  /** Compile a whole rule set: digits -> { first, order, index }. */
  function compile(rules) {
    var out = {};
    for (var d in rules) {
      if (hasOwn.call(rules, d) && rules[d] && typeof rules[d] === "object") out[d] = compiled(rules[d]);
    }
    return out;
  }

  /**
   * The rule's words whose context matches the previous words, best first:
   * longest matching phrase, then the word's place in the rule.
   * prevs: normalized, most recent first (see normalizePrev).
   */
  function pickTargets(c, prevs) {
    var keys = [];
    if (!prevs.length) keys.push(NONE);
    for (var n = 1; n <= 3 && n <= prevs.length; n++) {
      keys.push(prevs.slice(0, n).reverse().join(" "));
    }
    var best = Object.create(null), hits = [];
    for (var i = 0; i < keys.length; i++) {
      var list = c.index[keys[i]];
      if (!list) continue;
      for (var j = 0; j < list.length; j++) {
        var h = list[j];
        var cur = best[h.word];
        if (!cur) { cur = best[h.word] = { word: h.word, k: 0, pos: h.pos }; hits.push(cur); }
        if (h.k > cur.k) cur.k = h.k;
      }
    }
    hits.sort(function (a, b) { return (b.k - a.k) || (a.pos - b.pos); });
    return hits.map(function (h) { return h.word; });
  }

  /**
   * Reorder TouchPal's candidate list for the given digit sequence:
   *   1. rule.first, if set;
   *   2. words whose context matches (longest phrase first, then rule order);
   *   3. the rest of the rule's words, in rule order (inserted if missing);
   *   4. everything else TouchPal offered, in its order.
   * Case-insensitive duplicates are dropped (earliest kept).
   * prev: previous words (array, most recent first), a typed string in
   * reading order ("had to"), or null / "^" for none.
   * Returns the SAME array when no rule exists or the result is identical,
   * else a new array (the input is never mutated). Idempotent.
   */
  function reorder(candidates, digits, prev, rules) {
    if (!rules || !Array.isArray(candidates) || !hasOwn.call(rules, digits)) return candidates;
    var rule = rules[digits];
    if (!rule || typeof rule !== "object") return candidates;

    var c = compiled(rule);
    var want = (c.first ? [c.first] : []).concat(pickTargets(c, normalizePrev(prev)), c.order);

    var offered = Object.create(null);
    for (var i = 0; i < candidates.length; i++) {
      var cand = candidates[i];
      if (typeof cand !== "string") continue;
      var ck = wordKey(cand);
      if (!(ck in offered)) offered[ck] = cand;
    }

    var out = [], seen = Object.create(null);
    for (i = 0; i < want.length; i++) {
      var w = want[i], key = wordKey(w);
      if (key in seen) continue;
      seen[key] = true;
      // A rule word written with capitals ("I", "I'm", "D&D") is deliberate and
      // wins; an all-lowercase rule word keeps TouchPal's casing when offered.
      out.push((w !== w.toLowerCase() || !(key in offered)) ? w : offered[key]);
    }
    for (i = 0; i < candidates.length; i++) {
      cand = candidates[i];
      if (typeof cand === "string") {
        ck = wordKey(cand);
        if (ck in seen) continue;
        seen[ck] = true;
      }
      out.push(cand);
    }

    if (out.length === candidates.length) {
      for (i = 0; i < out.length && out[i] === candidates[i]; i++) {}
      if (i === out.length) return candidates;
    }
    return out;
  }

  /**
   * Check a { enabled, rules } object. Returns null when valid, otherwise a
   * human-readable error string.
   */
  function validate(obj) {
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return "top level must be an object like {\"enabled\": true, \"rules\": {...}}";
    if (hasOwn.call(obj, "enabled") && typeof obj.enabled !== "boolean") return "\"enabled\" must be true or false";
    var rules = obj.rules;
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) return "\"rules\" must be an object mapping digits to rules";
    for (var digits in rules) {
      if (!hasOwn.call(rules, digits)) continue;
      var where = "rules[\"" + digits + "\"]";
      if (!/^[0-9]+$/.test(digits)) return where + ": the key must be digits only (0-9)";
      var rule = rules[digits];
      if (!rule || typeof rule !== "object" || Array.isArray(rule)) return where + " must be an object";
      var n = 0;
      for (var word in rule) {
        if (!hasOwn.call(rule, word)) continue;
        n++;
        var v = rule[word];
        if (word === "first") {
          if (typeof v !== "string" || !v.trim()) return where + ".first must be a non-empty string";
          continue;
        }
        if (!word.trim()) return where + ": candidate words must not be empty";
        if (!Array.isArray(v)) return where + "[\"" + word + "\"] must be an array of previous words, e.g. [\"very\", \"so\"]";
        for (var i = 0; i < v.length; i++) {
          if (typeof v[i] !== "string" || !v[i].trim()) return where + "[\"" + word + "\"][" + i + "] must be a non-empty string (use \"^\" for no previous word)";
          var parts = v[i].trim().split(/\s+/);
          if (parts.length > 3) return where + "[\"" + word + "\"][" + i + "] \"" + v[i] + "\": previous words can be at most 3 words";
          if (parts.length > 1 && parts.indexOf(NONE) !== -1) return where + "[\"" + word + "\"][" + i + "] \"" + v[i] + "\": \"^\" (no previous word) must be on its own, not inside a phrase";
        }
      }
      if (!n) return where + " is empty";
    }
    return null;
  }

  var api = {
    DEFAULTS: DEFAULTS,
    NONE: NONE,
    reorder: reorder,
    validate: validate,
    compile: compile,
    prevWordFromText: prevWordFromText,
    prevWordsFromText: prevWordsFromText,
    prevKey: prevKey,
    phraseKey: phraseKey,
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;            // Node (tests)
  } else {
    root.PredictCore = api;          // browser
  }
})(typeof window !== "undefined" ? window : this);
