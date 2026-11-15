import { ListingRepository, buyerListingSelect } from '../../src/modules/catalogue/listing.repository';

describe('ListingRepository buyer boundary', () => {
  it('queries only published listings and never selects reserve terms', async () => {
    const findFirst = jest.fn().mockResolvedValue(null);
    const repository = new ListingRepository({ listing: { findFirst } } as never);

    await repository.findPublishedForBuyer('listing-id');

    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'listing-id', status: 'PUBLISHED' },
      select: buyerListingSelect,
    }));
    expect(JSON.stringify(buyerListingSelect)).not.toContain('reserveTerms');
    expect(JSON.stringify(buyerListingSelect)).not.toContain('encryptedReserveAmount');
  });
});
