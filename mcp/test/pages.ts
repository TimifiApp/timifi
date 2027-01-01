// Synthetic public fields only. The production payload also contains patient reviews.
function page(pageProps: unknown) {
  return (
    '<script type="application/json" id="__NEXT_DATA__">' +
    JSON.stringify({ props: { pageProps } }) +
    '</script>'
  )
}
export function results(
  text: string,
  route = '',
  result: unknown[] = [
    {
      type: 'doctor',
      title: 'پزشک نمونه',
      url: '/dr/example/?tracking=1',
      display_expertise: 'پزشک عمومی',
    },
  ],
  total = result.length,
) {
  return page({
    dehydratedState: {
      queries: [
        {
          queryKey: ['search', { route, query: { text } }],
          state: { data: { search: { result, total, is_landing: false, degraded: false } } },
        },
      ],
    },
  })
}
export const bio = page({
  slug: 'example',
  information: { display_name: 'پزشک نمونه', councilMedicalCode: 123 },
  expertises: { expertises: [{ degree_name: 'پزشک', expertise_name: 'عمومی' }] },
  centers: [{ address: 'مطب نمونه' }, { address: 'غیرفعال', is_active: false }],
  feedbacks: ['private'],
})
