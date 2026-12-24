const q = (selector) => document.querySelector(selector);
const nest = q("#nest"),
  art = q("#art"),
  status = q("#status"),
  actions = q("#actions"),
  find = q("#find button");
const picture = (svg) => "data:image/svg+xml," + encodeURIComponent(svg);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let person = null,
  cracks = 0,
  turn = 0;

const say = {
  name: "That is not a GitHub username. Use letters, numbers and single hyphens.",
  nobody: "No person on GitHub has that username. Check the spelling.",
  hidden: "The owner of this account chose to hide its pinmon.",
  visitor: "You found many eggs. Try again in ",
  full: "The Incubator is very busy. Try again in ",
  github: "GitHub is not answering. Try again in ",
  down: "The Incubator is not working. Try again in ",
  code: "That code is too old. Get a new one.",
  bio: "Your bio does not have the code yet. Save it on GitHub, then try again.",
};
const span = (seconds) => {
  const [n, unit] =
    seconds < 60 ? [seconds, "second"] : [Math.ceil(seconds / 60), "minute"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
};
const explain = ({ reason, wait }) => {
  const text = say[reason] ?? say.down;
  return text.endsWith(" in ") ? text + span(wait ?? 60) + "." : text;
};

// Waits in the queue for as long as the server says, and asks again.
async function ask(url, options, tell, active) {
  while (active()) {
    let response, body;
    try {
      response = await fetch(url, options);
      body = await response.json();
    } catch {
      return { error: "The Incubator did not answer. Check your connection." };
    }
    if (response.ok && response.status !== 202) return { body };
    if (response.status !== 202) return { error: explain(body) };
    for (let left = body.wait; left > 0 && active(); left--) {
      if (left > 2)
        tell(`Many eggs are arriving. Yours is next in ${span(left)}.`);
      await sleep(1000);
    }
  }
  return {};
}

function rest() {
  person = null;
  cracks = 0;
  nest.className = "";
  nest.disabled = true;
  actions.hidden = true;
  art.src = "/egg.svg";
  art.alt = "An egg";
}

q("#find").addEventListener("submit", async (event) => {
  event.preventDefault();
  const mine = ++turn;
  const name = q("#name").value.trim().replace(/^@/, "");
  rest();
  nest.className = "warm";
  find.disabled = true;
  status.textContent = "Looking for the egg…";
  const { body, error } = await ask(
    "/api/egg?name=" + encodeURIComponent(name),
    {},
    (text) => (status.textContent = text),
    () => mine === turn,
  );
  if (mine !== turn) return;
  find.disabled = false;
  nest.className = "";
  if (error) {
    status.textContent = error;
    return;
  }
  person = body;
  art.src = picture(person.eggs[0]);
  art.alt = `The egg of ${person.login}`;
  nest.disabled = false;
  status.textContent = `The egg of @${person.login} is warm. Tap it to help.`;
  nest.focus();
});

nest.addEventListener("click", async () => {
  if (!person) return;
  if (cracks > 3) return cheer();
  cracks++;
  nest.className = "";
  void nest.offsetWidth;
  nest.className = "crack";
  if (cracks < 4) {
    art.src = picture(person.eggs[cracks]);
    status.textContent = ["", "Tap again.", "Something moves!", "Almost…"][
      cracks
    ];
    return;
  }
  nest.className = "";
  art.alt = `The pinmon of ${person.login}`;
  status.textContent = `Hello, @${person.login}! ${person.element}.`;
  const card = q("#card");
  card.src = person.card;
  card.alt = `README card: @${person.login}, ${person.element}`;
  q("#open").href = person.pingit;
  actions.hidden = false;
  cheer();
});
async function cheer() {
  const mine = person;
  for (const [pose, time] of [
    ["jump", 350],
    ["idle", 900],
    ["blink", 150],
    ["idle", 0],
  ]) {
    if (person !== mine) return;
    art.src = picture(person.poses[pose]);
    await sleep(time);
  }
}

const label = (button, text) => {
  const before = (button.dataset.text ??= button.textContent);
  button.textContent = text;
  clearTimeout(button.timer);
  button.timer = setTimeout(() => (button.textContent = before), 2500);
};
q("#copy").addEventListener("click", async (event) => {
  const text = `[![The pinmon of ${person.login}](${location.origin}${person.card})](${location.origin}/)`;
  try {
    await navigator.clipboard.writeText(text);
    label(event.target, "Copied");
  } catch {
    status.textContent = "Copy this text: " + text;
  }
});
q("#download").addEventListener("click", (event) => {
  const { id, created, login } = person;
  const file = new Blob([JSON.stringify({ version: 1, id, created })], {
    type: "application/json",
  });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = `pingit-egg-${login}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  label(event.target, "Downloaded");
});

const answer = q("#answer"),
  proof = q("#proof");
let request = null;
const send = (body) =>
  ask(
    "/api/privacy",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
    (text) => (answer.textContent = text),
    () => true,
  );
q("#privacy").addEventListener("submit", async (event) => {
  event.preventDefault();
  proof.hidden = true;
  answer.textContent = "";
  const wanted = {
    name: q("#mine").value.trim().replace(/^@/, ""),
    action: q("#action").value,
  };
  const { body, error } = await send(wanted);
  if (error) return (answer.textContent = error);
  request = wanted;
  q("#code").textContent = body.code;
  proof.hidden = false;
});
q("#check").addEventListener("click", async (event) => {
  event.target.disabled = true;
  answer.textContent = "Reading your bio…";
  const { body, error } = await send({ ...request, done: true });
  event.target.disabled = false;
  if (error) return (answer.textContent = error);
  proof.hidden = true;
  answer.textContent =
    body.done === "hide"
      ? "Your pinmon is hidden. A README card may take a few hours to change."
      : "Your pinmon can be found again.";
});
