import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Trash2, Image as ImageIcon } from 'lucide-react';
import { resolveProductImage } from '../utils/productImages';
import { isOutOfStock } from '../utils/productAvailability';

const SortableProductCard = ({ product, handleOpenModal, handleDelete, handleToggleActive }) => {
    const hidden = product.is_active === false;
    const outOfStock = !hidden && isOutOfStock(product);
    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
    } = useSortable({ id: product.id });

    const style = {
        transform: CSS.Transform.toString(transform),
        transition,
        touchAction: 'auto',
    };

    const resolvedImg = resolveProductImage(product);

    const sizes = product.options?.sizes || [];
    const pricedSizes = sizes.filter(size => Number(size.price) > 0).length;
    const flavors = (product.options?.flavors?.length || 0) + (product.options?.natural ? 1 : 0);
    const choices = [
        sizes.length ? `${pricedSizes}/${sizes.length} quantidades com preço` : null,
        flavors ? `${flavors} sabores` : null,
    ].filter(Boolean).join(' · ');

    return (
        <div ref={setNodeRef} style={style} className="product-card-sortable">
            <div className={`prod-card ${hidden ? 'is-hidden' : ''}`}>
                <button type="button" className="prod-grip" aria-label={`Reordenar ${product.name}`} {...attributes} {...listeners} title="Arraste para reordenar">
                    <GripVertical size={17} aria-hidden="true" />
                </button>

                {hidden && <span className="prod-state">Fora do site</span>}
                {outOfStock && <span className="prod-state is-out">Esgotado</span>}

                <div className="prod-photo">
                    {resolvedImg ? <img src={resolvedImg} alt={product.name} /> : <ImageIcon size={40} aria-hidden="true" />}
                </div>

                <div className="prod-info">
                    <h3>{product.name}</h3>
                    {product.description && <p className="prod-text">{product.description}</p>}
                    {choices && <p>{choices}</p>}
                    {Number(product.price) > 0 ? (
                        <p className="prod-price">{pricedSizes > 1 ? 'A partir de ' : ''}R$ {parseFloat(product.price).toFixed(2).replace('.', ',')}</p>
                    ) : (
                        <p className="prod-price is-none">Sem preço</p>
                    )}
                </div>

                {/* Botões param o clique para não começar a arrastar. */}
                <div className="prod-buttons">
                    <button type="button" onClick={(event) => { event.stopPropagation(); handleOpenModal(product); }}>Editar</button>
                    <button type="button" className={hidden ? 'is-show' : ''} onClick={(event) => { event.stopPropagation(); handleToggleActive(product); }} aria-label={`${hidden ? 'Colocar no site' : 'Tirar do site'}: ${product.name}`}>
                        {hidden ? 'Colocar no site' : 'Tirar do site'}
                    </button>
                    <button type="button" onClick={(event) => { event.stopPropagation(); handleDelete(product.id); }} aria-label={`Excluir ${product.name}`} title="Excluir"><Trash2 size={17} aria-hidden="true" /></button>
                </div>
            </div>
        </div>
    );
};

export default SortableProductCard;
