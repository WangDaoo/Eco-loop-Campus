import collections, sys
rows = [l.rstrip('\n').split('\t') for l in open(sys.argv[1], encoding='utf-8')]
bad = [r for r in rows if r[1] != r[2]]
print(f'RESULT {rows[0][0]}: {len(bad)} wrong of {len(rows)}')
for value, n in collections.Counter(r[2] for r in bad).most_common(): print('  wrong:', value, n)
