// The day you're looking at, shared by the Plan's list and its map, so switching between them
// never loses your place.
let day: number | null = null
export const planDay = () => day
export const setPlanDay = (d: number) => { day = d }
