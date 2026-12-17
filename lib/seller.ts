/**
 * Who sells "remeed design". All of it is shown on the legal page, as French law
 * asks of a seller. While a field is empty, the order button stays hidden,
 * whatever the server says.
 */
export const SELLER = {
  /** First and last name; "EI" (entrepreneur individuel) is added where it must be. */
  name: 'Evan Hoizey',
  address: '',
  siret: '',
  email: 'contact@remeed.fr',
  phone: '',
  /** Consumer mediator joined: name, postal address, website. */
  mediator: '',
};

export const sellerReady = (s: typeof SELLER = SELLER): boolean => Object.values(s).every((v) => v.trim().length > 0);
