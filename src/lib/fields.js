// What the quote form's email and ZIP fields accept. The form checks them as
// they're filled in, and app/api/contact checks them again, so a lead always
// arrives with a usable email, the city and a California ZIP code (the street
// address is optional since 12-01, Andranik's request). (The phone's rules
// are in lib/phone.js.)

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ZIP_PATTERN = /^\d{5}(-\d{4})?$/;

// LeTara builds in California, whose ZIP codes run 90001 to 96162.
export const isCaliforniaZip = (zip) => {
  const n = Number(String(zip).slice(0, 5));
  return n >= 90001 && n <= 96162;
};
