import { useState, useEffect } from 'react';
import Button from './staff/StaffButton';
import '../styles/admin-products.css';
import { Plus, Trash2, X, Upload, Image as ImageIcon } from 'lucide-react';
import { toast } from 'sonner';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    rectSortingStrategy,
} from '@dnd-kit/sortable';
import SortableProductCard from './SortableProductCard';
import { adminProductsApi } from '../lib/productsApi';
import { resolveProductImage } from '../utils/productImages';
import { loadFlavors } from '../utils/productOptions';
import ProductOptionsEditor from './ProductOptionsEditor';

const emptyOptions = { sizes: [], flavors: [], natural: false, flavorPrice: '' };
const optionsFromProduct = product => {
    const raw = product?.options || {};
    return {
        sizes: (Array.isArray(raw.sizes) ? raw.sizes : []).map(size => ({ label: size.label || '', price: size.price ?? '' })),
        flavors: Array.isArray(raw.flavors) ? raw.flavors : [],
        natural: raw.natural === true,
        flavorPrice: Number(raw.flavor_price) > 0 ? raw.flavor_price : '',
    };
};

// `api` define o caminho até o servidor: admin (padrão) ou farmacêutico.
const AdminProducts = ({ api = adminProductsApi }) => {
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingProduct, setEditingProduct] = useState(null);
    const [activeId, setActiveId] = useState(null); // For drag overlay
    const [visibility, setVisibility] = useState('all');

    // Form State
    const [name, setName] = useState('');
    const [description, setDescription] = useState('');
    const [composition, setComposition] = useState('');
    const [warnings, setWarnings] = useState('');
    const [price, setPrice] = useState('');
    const [imageFile, setImageFile] = useState(null);
    const [imagePreview, setImagePreview] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [options, setOptions] = useState(emptyOptions);
    const [catalog, setCatalog] = useState([]);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8, // Require 8px movement before drag starts (prevents accidental clicks)
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    useEffect(() => {
        fetchProducts();
        loadFlavors(true).then(setCatalog).catch(() => toast.error('Não foi possível carregar a lista de sabores.'));
    }, []);

    // Catálogo de sabores: vale para todos os produtos.
    const handleAddFlavor = async name => {
        try {
            const flavor = await api.addFlavor(name);
            setCatalog(current => [...current, flavor]);
            toast.success(`Sabor "${flavor.name}" incluído na lista.`);
            return flavor;
        } catch (error) { toast.error(error.message); return null; }
    };
    const handleRemoveFlavor = async id => {
        try {
            await api.removeFlavor(id);
            setCatalog(current => current.filter(flavor => flavor.id !== id));
            setProducts(current => current.map(product => ({ ...product, options: { ...(product.options || {}), flavors: (product.options?.flavors || []).filter(flavor => flavor !== id) } })));
            toast.success('Sabor excluído de todos os produtos.');
            return true;
        } catch (error) { toast.error(error.message); return false; }
    };

    const fetchProducts = async () => {
        try {
            const list = await api.list();
            setProducts(list.map(p => ({ ...p, image_url: resolveProductImage(p) })));
        } catch (error) {
            console.error('Error fetching products:', error);
            toast.error(error.message || 'Não foi possível carregar os produtos.');
        } finally {
            setLoading(false);
        }
    };

    const handleDragStart = (event) => {
        setActiveId(event.active.id);
    };

    const handleDragEnd = (event) => {
        const { active, over } = event;
        setActiveId(null);

        if (active.id !== over.id) {
            setProducts((items) => {
                const oldIndex = items.findIndex((item) => item.id === active.id);
                const newIndex = items.findIndex((item) => item.id === over.id);

                const newItems = arrayMove(items, oldIndex, newIndex);

                // NÃO salva automaticamente - usuário deve clicar no botão
                return newItems;
            });
        }
    };

    const updateOrder = async (updatedProducts) => {
        try {
            await api.reorder(updatedProducts.map(product => product.id));
        } catch (error) {
            console.error('Error updating order:', error);
            toast.error('Erro ao salvar ordem.');
            throw error;
        }
    };

    const handleSaveOrder = async () => {
        try {
            await updateOrder(products);
            toast.success('Ordem salva com sucesso!');
        } catch {
            // A mensagem específica já foi exibida em updateOrder.
        }
    };

    const handleOpenModal = (product = null) => {
        setEditingProduct(product);
        if (product) {
            setName(product.name);
            setDescription(product.description || '');
            setComposition(product.composition || '');
            setWarnings(product.warnings || '');
            setPrice(product.price || '');
            setImagePreview(product.image_url);
            setOptions(optionsFromProduct(product));
        } else {
            setName('');
            setDescription('');
            setComposition('');
            setWarnings('');
            setPrice('');
            setImagePreview(null);
            setOptions(emptyOptions);
        }
        setImageFile(null);
        setIsModalOpen(true);
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (file) {
            setImageFile(file);
            // Clean up previous preview URL
            if (imagePreview && imagePreview.startsWith('blob:')) {
                URL.revokeObjectURL(imagePreview);
            }
            setImagePreview(URL.createObjectURL(file));
        }
    };

    // Cleanup preview URL on unmount
    useEffect(() => {
        return () => {
            if (imagePreview && imagePreview.startsWith('blob:')) {
                URL.revokeObjectURL(imagePreview);
            }
        };
    }, [imagePreview]);

    const handleSave = async (e) => {
        e.preventDefault();
        const sizes = options.sizes.filter(size => size.label.trim()).map(size => ({ label: size.label.trim(), price: size.price === '' || size.price === null ? null : Number(size.price) }));
        const labels = sizes.map(size => size.label.toLowerCase());
        if (new Set(labels).size !== labels.length) { toast.error('Há quantidades repetidas. Use um nome diferente para cada uma.'); return; }
        setUploading(true);

        try {
            let imageUrl = editingProduct?.image_url || null;
            if (imageFile) imageUrl = await api.uploadImage(imageFile);
            const savedProduct = await api.save({
                id: editingProduct?.id ?? null,
                name,
                description,
                composition,
                warnings,
                price: !price ? 0 : Number(price),
                image_url: imageUrl,
                options: { sizes, flavors: options.flavors, natural: options.natural, flavor_price: options.flavorPrice === '' ? 0 : Number(options.flavorPrice) },
            });
            if (!savedProduct) throw new Error('Não foi possível salvar o produto');
            setProducts(prev => editingProduct
                ? prev.map(product => product.id === savedProduct.id ? savedProduct : product)
                : [...prev, savedProduct]);
            toast.success(editingProduct ? 'Produto atualizado!' : 'Produto criado!');

            setIsModalOpen(false);

        } catch (error) {
            console.error('Error saving product:', error);
            toast.error(`Erro ao salvar: ${error.message}`);
        } finally {
            setUploading(false);
        }
    };

    // Fora do site: some da loja e do checkout, mas segue aqui para voltar depois.
    const handleToggleActive = async product => {
        const active = product.is_active === false;
        if (active && !confirm(`Colocar "${product.name}" de volta no site? Ele volta a aparecer para os clientes e para a revisão do Google. Confirme antes com o responsável técnico.`)) return;
        try {
            const saved = await api.setActive(product.id, active);
            setProducts(prev => prev.map(item => item.id === saved.id ? saved : item));
            toast.success(active ? 'Produto de volta no site.' : 'Produto fora do site. Ele continua aqui no painel.');
        } catch (error) {
            console.error('Error changing product visibility:', error);
            toast.error(error.message || 'Não foi possível alterar o produto.');
        }
    };

    const hiddenCount = products.filter(product => product.is_active === false).length;
    const visibilityFilters = [
        { id: 'all', label: `Todos (${products.length})` },
        { id: 'active', label: `No site (${products.length - hiddenCount})` },
        { id: 'hidden', label: `Fora do site (${hiddenCount})` },
    ];
    const shownProducts = products.filter(product => visibility === 'all' || (visibility === 'hidden') === (product.is_active === false));

    const handleDelete = async (id) => {
        if (!confirm('Tem certeza que deseja excluir este produto?')) return;

        try {
            await api.remove(id);
            setProducts(prev => prev.filter(p => p.id !== id));
            toast.success('Produto excluído.');
        } catch (error) {
            console.error('Error deleting:', error);
            toast.error('Erro ao excluir produto.');
        }
    };

    const draggedProduct = activeId ? products.find(product => product.id === activeId) : null;

    return (
        <div className="prod-admin">
            <div className="prod-bar">
                <div role="group" aria-label="Filtrar produtos" className="gx-tabs">
                    {visibilityFilters.map(item => (
                        <button key={item.id} type="button" aria-pressed={visibility === item.id} onClick={() => setVisibility(item.id)}>
                            {item.label}
                        </button>
                    ))}
                </div>
                <div className="prod-actions">
                    <Button variant="outline" onClick={handleSaveOrder}>Salvar ordem</Button>
                    <Button variant="primary" onClick={() => handleOpenModal()}><Plus size={18} aria-hidden="true" /> Novo produto</Button>
                </div>
            </div>
            <p className="prod-hint">Produto fora do site não aparece na loja nem pode ser comprado. Ele continua aqui e pode voltar quando quiser.</p>

            <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragCancel={() => setActiveId(null)}
            >
                <div className="prod-grid">
                    <SortableContext
                        items={shownProducts.map(p => p.id)}
                        strategy={rectSortingStrategy}
                    >
                        {shownProducts.length === 0 && !loading && (
                            <p className="gx-empty">
                                {products.length === 0 ? 'Nenhum produto cadastrado.' : 'Nenhum produto neste filtro.'}
                            </p>
                        )}

                        {shownProducts.map(product => (
                            <SortableProductCard
                                key={product.id}
                                product={product}
                                handleOpenModal={handleOpenModal}
                                handleDelete={handleDelete}
                                handleToggleActive={handleToggleActive}
                            />
                        ))}
                    </SortableContext>
                </div>

                <DragOverlay>
                    {draggedProduct ? (
                        <div className="prod-card">
                            <div className="prod-photo">
                                {draggedProduct.image_url ? <img src={draggedProduct.image_url} alt={draggedProduct.name} /> : <ImageIcon size={40} aria-hidden="true" />}
                            </div>
                            <div className="prod-info"><h3>{draggedProduct.name}</h3></div>
                        </div>
                    ) : null}
                </DragOverlay>
            </DndContext>

            {isModalOpen && (
                <div className="prod-modal">
                    <div className="prod-modal-box" role="dialog" aria-modal="true" aria-labelledby="prod-modal-title">
                        <div className="prod-modal-head">
                            <h2 id="prod-modal-title">{editingProduct ? 'Editar produto' : 'Novo produto'}</h2>
                            <Button type="button" variant="ghost" className="gx-btn-icon" onClick={() => setIsModalOpen(false)} aria-label="Fechar"><X size={22} aria-hidden="true" /></Button>
                        </div>

                        <form onSubmit={handleSave} className="prod-form">
                            <div className="gx-field">
                                <span>Imagem do produto</span>
                                <label className="prod-upload">
                                    {imagePreview ? <img src={imagePreview} alt="Imagem escolhida" /> : <span><Upload size={18} aria-hidden="true" /> Escolher imagem</span>}
                                    <input type="file" accept="image/*" onChange={handleFileChange} aria-label="Imagem do produto" />
                                </label>
                            </div>

                            <label className="gx-field"><span>Nome do produto</span>
                                <input type="text" required value={name} onChange={e => setName(e.target.value)} />
                            </label>

                            <label className="gx-field"><span>Descrição</span>
                                <textarea rows="3" value={description} onChange={e => setDescription(e.target.value)} />
                            </label>

                            <label className="gx-field" htmlFor="product-composition"><span>Composição</span>
                                <textarea id="product-composition" rows="2" maxLength={2000} value={composition} onChange={e => setComposition(e.target.value)} />
                            </label>

                            <div className="gx-field">
                                <label htmlFor="product-warnings" className="gx-label">Advertências</label>
                                <textarea id="product-warnings" rows="2" maxLength={2000} value={warnings} onChange={e => setWarnings(e.target.value)} />
                                <small className="gx-help">Preencha composição e advertências com o responsável técnico. Só aparecem no site quando preenchidas.</small>
                            </div>

                            <ProductOptionsEditor value={options} onChange={setOptions} catalog={catalog} onAddFlavor={handleAddFlavor} onRemoveFlavor={handleRemoveFlavor} />

                            {options.sizes.length === 0 && <div className="gx-field">
                                <label htmlFor="product-price" className="gx-label">Preço (R$), opcional</label>
                                <div className="prod-price-row">
                                    <input id="product-price" type="number" step="0.01" value={price} onChange={e => setPrice(e.target.value)} placeholder="0,00" />
                                    <Button type="button" variant="outline" className="gx-btn-icon" onClick={() => setPrice(0)} title="Remover preço" aria-label="Remover preço"><Trash2 size={18} aria-hidden="true" /></Button>
                                </div>
                                <small className="gx-help">Deixe em branco ou clique na lixeira para ocultar o preço.</small>
                            </div>}

                            <div className="prod-form-end">
                                <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)}>Cancelar</Button>
                                <Button type="submit" variant="primary" disabled={uploading}>{uploading ? 'Salvando...' : 'Salvar produto'}</Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default AdminProducts;
