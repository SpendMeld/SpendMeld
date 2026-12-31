const menuButton = document.querySelector(".menu-toggle");
const navigation = document.querySelector(".site-nav");

menuButton.addEventListener("click", () => {
  const isOpen = menuButton.getAttribute("aria-expanded") === "true";
  menuButton.setAttribute("aria-expanded", String(!isOpen));
  navigation.classList.toggle("is-open", !isOpen);
});

navigation.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    menuButton.setAttribute("aria-expanded", "false");
    navigation.classList.remove("is-open");
  }
});

const revealElements = document.querySelectorAll(".reveal");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

if (reducedMotion || !("IntersectionObserver" in window)) {
  revealElements.forEach((element) => element.classList.add("is-visible"));
} else {
  document.documentElement.classList.add("motion-ready");
  const revealObserver = new IntersectionObserver(
    (entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.14, rootMargin: "0px 0px -35px 0px" },
  );
  revealElements.forEach((element) => revealObserver.observe(element));
}

// Measure only while the illustration is visible. No continuous animation loop.
const motion = matchMedia("(prefers-reduced-motion: reduce)");
const field = document.querySelector(".coin-field");
if (field && "IntersectionObserver" in window) {
  let visible = false;
  let frame = 0;
  function paint() {
    frame = 0;
    const { top, height } = field.getBoundingClientRect();
    const progress = Math.min(1, Math.max(0, (innerHeight - top) / (innerHeight + height)));
    const offset = (progress - 0.44).toFixed(4);
    field.style.setProperty("--progress", offset);
    field.parentElement.style.setProperty("--progress", offset);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function syncMotion() {
    if (visible && !motion.matches) {
      window.addEventListener("scroll", schedule, { passive: true });
      window.addEventListener("resize", schedule);
      schedule();
    } else {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
      frame = 0;
    }
  }
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    syncMotion();
  }).observe(field);
  motion.addEventListener("change", syncMotion);
}

const bill = document.querySelector("#bill");
const people = document.querySelector("#people");
const shares = document.querySelector("#shares");
const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
function calculate() {
  const input = bill.value.trim();
  const count = Number(people.value);
  const validBill = /^\d{1,9}(?:\.\d{1,2})?$/.test(input) && Number(input) > 0;
  const validCount = /^\d{1,3}$/.test(people.value) && count >= 2 && count <= 100;
  bill.setAttribute("aria-invalid", String(!validBill));
  people.setAttribute("aria-invalid", String(!validCount));
  shares.classList.add("detail");
  if (!validBill || !validCount) {
    shares.textContent = !validBill ? "Enter a positive amount with up to two decimals." : "Choose 2 to 100 people.";
    return;
  }
  const paise = Math.round(Number(input) * 100);
  const each = Math.floor(paise / count);
  const extra = paise % count;
  const amount = (n) => rupees.format(n / 100);
  shares.classList.toggle("detail", extra > 0);
  shares.textContent = extra
    ? `${extra} × ${amount(each + 1)} + ${count - extra} × ${amount(each)}`
    : `${amount(each)} each`;
}
if (bill && people && shares) {
  bill.addEventListener("input", calculate);
  people.addEventListener("input", calculate);
  calculate();
}
document.querySelector('a[href="#sharing"]')?.addEventListener("click", () => {
  document.querySelector("#sharing").open = true;
});
