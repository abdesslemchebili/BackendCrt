function idGetter(schema) {
  schema.virtual('id').get(function getId() {
    return this._id?.toString();
  });
  schema.set('toJSON', {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      delete ret._id;
      delete ret.passwordHash;
      return ret;
    },
  });
}

module.exports = { idGetter };
