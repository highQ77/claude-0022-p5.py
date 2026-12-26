
/** Runs a published program. `files` has a function for each Python file. */
p5py.run = async (main, files) => {
  const done = new Map(), { $p5 } = p5py.sketch ? await p5py.sketch() : {};
  const use = async name => { // what the file defines; it runs when first imported
    if (done.has(name)) return done.get(name);
    const names = {}; done.set(name, names);
    await files[name](p5py.runtime, $p5, use, get => { for (const k in get) Object.defineProperty(names, k, { enumerable: true, get: get[k] }); });
    return names;
  };
  await use(main);
};
